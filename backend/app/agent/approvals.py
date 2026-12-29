"""Eksekusi Gerbang Persetujuan (Human-in-the-Loop): setujui, ubah, tolak, dan kirim ulang PO."""
from __future__ import annotations

import sqlite3
from datetime import date
from typing import Any

import httpx

from .. import db
from ..config import Settings
from ..domain import inventory
from ..formatting import BULAN, rp
from . import webhook


class ApprovalError(Exception):
    def __init__(self, status_code: int, message: str):
        super().__init__(message)
        self.status_code = status_code
        self.message = message


def _format_approval(row: sqlite3.Row) -> dict:
    return {
        "id": row["id"],
        "run_id": row["run_id"],
        "kind": row["kind"],
        "title": row["title"],
        "summary": row["summary"],
        "status": row["status"],
        "payload": db.from_json(row["payload_json"], {}),
        "edited_payload": db.from_json(row["edited_payload_json"], None),
        "decision_note": row["decision_note"],
        "decided_at": row["decided_at"],
        "created_at": row["created_at"],
    }


def _append_step(
    conn: sqlite3.Connection,
    run_id: str,
    kind: str,
    title: str,
    status: str = "ok",
    tool_name: str | None = None,
    detail: str | None = None,
    input_data: Any = None,
    output_data: Any = None,
) -> None:
    max_seq = conn.execute(
        "SELECT COALESCE(MAX(seq), 0) FROM agent_steps WHERE run_id = ?", (run_id,)
    ).fetchone()[0]
    conn.execute(
        """
        INSERT INTO agent_steps (run_id, seq, kind, title, tool_name, status, input_json, output_json, detail, duration_ms, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
        """,
        (
            run_id,
            int(max_seq) + 1,
            kind,
            title,
            tool_name,
            status,
            db.to_json(input_data) if input_data is not None else None,
            db.to_json(output_data) if output_data is not None else None,
            detail,
            db.now_iso(),
        ),
    )


def _maybe_complete_run(conn: sqlite3.Connection, run_id: str) -> None:
    pending = conn.execute(
        "SELECT COUNT(*) FROM approvals WHERE run_id = ? AND status = 'pending'",
        (run_id,),
    ).fetchone()[0]
    if pending == 0:
        conn.execute(
            "UPDATE agent_runs SET status = 'completed', updated_at = ? "
            "WHERE id = ? AND status = 'awaiting_approval'",
            (db.now_iso(), run_id),
        )


def list_approvals(
    path: Any,
    status: str | None = None,
    run_id: str | None = None,
) -> list[dict]:
    clauses: list[str] = []
    params: list[Any] = []
    if status:
        clauses.append("status = ?")
        params.append(status)
    if run_id:
        clauses.append("run_id = ?")
        params.append(run_id)
    where = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    with db.session(path) as conn:
        rows = conn.execute(
            f"SELECT * FROM approvals {where} ORDER BY created_at DESC, id DESC",
            params,
        ).fetchall()
    return [_format_approval(r) for r in rows]


def get_approval(path: Any, approval_id: str) -> dict:
    with db.session(path) as conn:
        row = conn.execute("SELECT * FROM approvals WHERE id = ?", (approval_id,)).fetchone()
    if not row:
        raise ApprovalError(404, f"Usulan persetujuan {approval_id} tidak ditemukan.")
    return _format_approval(row)


def _merge_po_edits(original: dict, edited: dict | None, note: str | None) -> tuple[dict, bool]:
    """Gabungkan suntingan pemilik pada PO (qty & catatan); harga tetap otoritatif dari server."""
    final = dict(original)
    changed = False

    if note is not None and note.strip() != (original.get("note") or "").strip():
        final["note"] = note.strip()
        changed = True

    if edited is None:
        return final, changed

    if "note" in edited and edited["note"] is not None:
        new_note = str(edited["note"]).strip()
        if new_note != (final.get("note") or "").strip():
            final["note"] = new_note
            changed = True

    if "items" in edited and isinstance(edited["items"], list):
        qty_by_id: dict[str, float] = {}
        for item in edited["items"]:
            if not isinstance(item, dict) or "ingredient_id" not in item:
                continue
            iid = str(item["ingredient_id"])
            try:
                q = float(item.get("qty", 0))
            except (TypeError, ValueError):
                raise ApprovalError(400, f"Jumlah untuk bahan {iid} tidak valid.")
            if q < 0:
                raise ApprovalError(400, f"Jumlah untuk bahan {iid} tidak boleh negatif.")
            qty_by_id[iid] = q

        new_items: list[dict] = []
        for orig_item in original.get("items", []):
            iid = orig_item["ingredient_id"]
            orig_qty = float(orig_item["qty"])
            q = qty_by_id.get(iid, orig_qty)
            if abs(q - orig_qty) > 1e-6:
                changed = True
            if q <= 0:
                changed = True
                continue
            clean_q = int(round(q)) if abs(q - round(q)) < 1e-6 else round(q, 2)
            unit_price = int(orig_item["unit_price"])
            subtotal = int(round(clean_q * unit_price))
            updated_item = dict(orig_item)
            updated_item["qty"] = clean_q
            updated_item["subtotal"] = subtotal
            updated_item["subtotal_teks"] = rp(subtotal)
            new_items.append(updated_item)

        if not new_items:
            raise ApprovalError(
                400,
                "Minimal satu bahan harus memiliki jumlah lebih dari 0. Gunakan tombol Tolak bila ingin membatalkan PO.",
            )

        total_amount = sum(int(it["subtotal"]) for it in new_items)
        final["items"] = new_items
        final["total_amount"] = total_amount
        final["total_amount_teks"] = rp(total_amount)

    return final, changed


async def approve(
    settings: Settings,
    http: httpx.AsyncClient,
    approval_id: str,
    edited_payload: dict[str, Any] | None = None,
    note: str | None = None,
) -> dict:
    """Setujui usulan (dengan atau tanpa perubahan), tulis ke DB, dan kirim webhook bila PO."""
    now = db.now_iso()
    po_to_send: tuple[str, dict, str] | None = None
    result_extra: dict[str, Any] = {}

    with db.session(settings.database_path) as conn:
        row = conn.execute("SELECT * FROM approvals WHERE id = ?", (approval_id,)).fetchone()
        if not row:
            raise ApprovalError(404, f"Usulan persetujuan {approval_id} tidak ditemukan.")
        if row["status"] != "pending":
            raise ApprovalError(409, f"Usulan {approval_id} sudah diputuskan ({row['status']}).")

        kind = row["kind"]
        run_id = row["run_id"]
        original = db.from_json(row["payload_json"], {})

        if kind == "purchase_order":
            final_payload, changed = _merge_po_edits(original, edited_payload, note)
            new_status = "edited" if changed else "approved"
            decision_note = (note or final_payload.get("note") or "").strip() or None

            cur = conn.execute(
                """
                UPDATE approvals
                SET status = ?, edited_payload_json = ?, decision_note = ?, decided_at = ?
                WHERE id = ? AND status = 'pending'
                """,
                (
                    new_status,
                    db.to_json(final_payload) if changed else None,
                    decision_note,
                    now,
                    approval_id,
                ),
            )
            if cur.rowcount != 1:
                raise ApprovalError(409, f"Usulan {approval_id} sudah diputuskan secara bersamaan.")

            po_id = db.next_po_id(conn)
            conn.execute(
                """
                INSERT INTO purchase_orders (
                    id, approval_id, run_id, supplier_id, supplier_name,
                    business_date, items_json, total_amount, note, status, webhook_status, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'approved', 'pending', ?)
                """,
                (
                    po_id,
                    approval_id,
                    run_id,
                    final_payload["supplier_id"],
                    final_payload["supplier_name"],
                    final_payload["business_date"],
                    db.to_json(final_payload["items"]),
                    int(final_payload["total_amount"]),
                    final_payload.get("note") or "",
                    now,
                ),
            )

            label_aksi = "Disetujui dengan perubahan" if changed else "Disetujui pemilik"
            _append_step(
                conn,
                run_id,
                kind="decision",
                title=f"{label_aksi}: {po_id} ({final_payload['supplier_name']})",
                status="ok",
                detail=f"Total {final_payload['total_amount_teks']} untuk {len(final_payload['items'])} bahan.",
                output_data={"po_id": po_id, "total_amount": final_payload["total_amount"]},
            )
            _maybe_complete_run(conn, run_id)

            webhook_payload = {
                "po_id": po_id,
                "business_name": settings.business_name,
                "owner_name": settings.owner_name,
                "business_date": final_payload["business_date"],
                "supplier_id": final_payload["supplier_id"],
                "supplier_name": final_payload["supplier_name"],
                "items": final_payload["items"],
                "total_amount": int(final_payload["total_amount"]),
                "total_amount_teks": final_payload["total_amount_teks"],
                "note": final_payload.get("note") or "",
                "approved_at": now,
            }
            po_to_send = (po_id, webhook_payload, run_id)

        elif kind == "daily_closing":
            final_payload = dict(original)
            bdate_str = str(final_payload.get("business_date") or "")
            try:
                bdate_obj = date.fromisoformat(bdate_str)
            except ValueError:
                raise ApprovalError(400, f"Tanggal tutup buku tidak valid: {bdate_str}")

            year_month = bdate_str[:7]
            month_label = f"{BULAN[bdate_obj.month - 1]} {bdate_obj.year}"
            existing_month = conn.execute(
                "SELECT business_date, closed_at FROM daily_closings "
                "WHERE substr(business_date, 1, 7) = ? LIMIT 1",
                (year_month,),
            ).fetchone()
            if existing_month:
                raise ApprovalError(
                    409,
                    f"Tutup buku {month_label} sudah dilakukan. Setiap bulan hanya bisa ditutup 1 kali.",
                )

            changed = False
            edited_note = note
            if edited_payload and "note" in edited_payload and edited_payload["note"] is not None:
                edited_note = str(edited_payload["note"])
            if edited_note is not None and edited_note.strip() != (original.get("note") or "").strip():
                final_payload["note"] = edited_note.strip()
                changed = True

            new_status = "edited" if changed else "approved"
            cur = conn.execute(
                """
                UPDATE approvals
                SET status = ?, edited_payload_json = ?, decision_note = ?, decided_at = ?
                WHERE id = ? AND status = 'pending'
                """,
                (
                    new_status,
                    db.to_json(final_payload) if changed else None,
                    (final_payload.get("note") or "").strip() or None,
                    now,
                    approval_id,
                ),
            )
            if cur.rowcount != 1:
                raise ApprovalError(409, f"Usulan {approval_id} sudah diputuskan secara bersamaan.")

            conn.execute(
                """
                INSERT INTO daily_closings (
                    business_date, approval_id, run_id, total_transactions, total_portions,
                    recorded_revenue, estimated_revenue, anomalies_count, stock_issues_count,
                    summary_json, note, closed_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(business_date) DO UPDATE SET
                    approval_id = excluded.approval_id,
                    run_id = excluded.run_id,
                    total_transactions = excluded.total_transactions,
                    total_portions = excluded.total_portions,
                    recorded_revenue = excluded.recorded_revenue,
                    estimated_revenue = excluded.estimated_revenue,
                    anomalies_count = excluded.anomalies_count,
                    stock_issues_count = excluded.stock_issues_count,
                    summary_json = excluded.summary_json,
                    note = excluded.note,
                    closed_at = excluded.closed_at
                """,
                (
                    final_payload["business_date"],
                    approval_id,
                    run_id,
                    int(final_payload["total_transactions"]),
                    int(final_payload["total_portions"]),
                    int(final_payload["recorded_revenue"]),
                    int(final_payload["estimated_revenue"]),
                    int(final_payload["anomalies_count"]),
                    int(final_payload["stock_issues_count"]),
                    db.to_json(final_payload),
                    final_payload.get("note") or "",
                    now,
                ),
            )
            _append_step(
                conn,
                run_id,
                kind="decision",
                title=f"Tutup buku disetujui ({final_payload['business_date']})",
                status="ok",
                detail=f"Omzet estimasi {final_payload['estimated_revenue_teks']}, {final_payload['total_transactions']} transaksi.",
            )
            _maybe_complete_run(conn, run_id)
            result_extra["daily_closing"] = final_payload

        else:
            raise ApprovalError(400, f"Jenis persetujuan tidak dikenal: {kind}")

    # Kirim webhook PO di luar transaksi DB agar koneksi SQLite tidak terkunci saat HTTP call
    if po_to_send is not None:
        po_id, webhook_payload, run_id = po_to_send
        wh = await webhook.send_po(settings, http, po_id, webhook_payload)
        with db.session(settings.database_path) as conn:
            _append_step(
                conn,
                run_id,
                kind="tool",
                tool_name="send_supplier_webhook",
                title=f"Kirim webhook {po_id} ke pemasok",
                status="ok" if wh["ok"] else "error",
                detail=(
                    f"Terkirim ke {wh['target_url']} (HTTP {wh['status_code']})"
                    if wh["ok"]
                    else f"Gagal kirim ke {wh['target_url']}: {wh['error']}"
                ),
                output_data=wh,
            )
            po_row = conn.execute("SELECT * FROM purchase_orders WHERE id = ?", (po_id,)).fetchone()
        result_extra["purchase_order"] = {
            "id": po_row["id"],
            "approval_id": po_row["approval_id"],
            "run_id": po_row["run_id"],
            "supplier_id": po_row["supplier_id"],
            "supplier_name": po_row["supplier_name"],
            "business_date": po_row["business_date"],
            "items": db.from_json(po_row["items_json"], []),
            "total_amount": int(po_row["total_amount"]),
            "total_amount_teks": rp(int(po_row["total_amount"])),
            "note": po_row["note"],
            "status": po_row["status"],
            "webhook_status": po_row["webhook_status"],
            "created_at": po_row["created_at"],
        }
        result_extra["webhook_event"] = wh

    return {"approval": get_approval(settings.database_path, approval_id), **result_extra}


def reject(settings: Settings, approval_id: str, reason: str) -> dict:
    clean_reason = reason.strip()
    if len(clean_reason) < 3:
        raise ApprovalError(400, "Alasan penolakan minimal 3 karakter.")

    now = db.now_iso()
    with db.session(settings.database_path) as conn:
        row = conn.execute("SELECT * FROM approvals WHERE id = ?", (approval_id,)).fetchone()
        if not row:
            raise ApprovalError(404, f"Usulan persetujuan {approval_id} tidak ditemukan.")
        if row["status"] != "pending":
            raise ApprovalError(409, f"Usulan {approval_id} sudah diputuskan ({row['status']}).")

        cur = conn.execute(
            """
            UPDATE approvals
            SET status = 'rejected', decision_note = ?, decided_at = ?
            WHERE id = ? AND status = 'pending'
            """,
            (clean_reason, now, approval_id),
        )
        if cur.rowcount != 1:
            raise ApprovalError(409, f"Usulan {approval_id} sudah diputuskan secara bersamaan.")

        _append_step(
            conn,
            row["run_id"],
            kind="decision",
            title=f"Ditolak pemilik: {row['title']}",
            status="ok",
            detail=clean_reason,
        )
        _maybe_complete_run(conn, row["run_id"])

    return {"approval": get_approval(settings.database_path, approval_id)}


async def resend_po(settings: Settings, http: httpx.AsyncClient, po_id: str) -> dict:
    with db.session(settings.database_path) as conn:
        po_row = conn.execute("SELECT * FROM purchase_orders WHERE id = ?", (po_id,)).fetchone()
    if not po_row:
        raise ApprovalError(404, f"Purchase Order {po_id} tidak ditemukan.")

    items = db.from_json(po_row["items_json"], [])
    payload = {
        "po_id": po_row["id"],
        "business_name": settings.business_name,
        "owner_name": settings.owner_name,
        "business_date": po_row["business_date"],
        "supplier_id": po_row["supplier_id"],
        "supplier_name": po_row["supplier_name"],
        "items": items,
        "total_amount": int(po_row["total_amount"]),
        "total_amount_teks": rp(int(po_row["total_amount"])),
        "note": po_row["note"] or "",
        "resent_at": db.now_iso(),
    }
    wh = await webhook.send_po(settings, http, po_id, payload)
    with db.session(settings.database_path) as conn:
        updated = conn.execute("SELECT * FROM purchase_orders WHERE id = ?", (po_id,)).fetchone()
    return {
        "purchase_order": {
            "id": updated["id"],
            "supplier_id": updated["supplier_id"],
            "supplier_name": updated["supplier_name"],
            "business_date": updated["business_date"],
            "items": items,
            "total_amount": int(updated["total_amount"]),
            "total_amount_teks": rp(int(updated["total_amount"])),
            "note": updated["note"],
            "status": updated["status"],
            "webhook_status": updated["webhook_status"],
            "created_at": updated["created_at"],
        },
        "webhook_event": wh,
    }


def receive_po(settings: Settings, po_id: str) -> dict:
    """Catat barang PO sudah diterima: stok bahan bertambah tepat satu kali."""
    now = db.now_iso()
    with db.session(settings.database_path) as conn:
        row = conn.execute("SELECT * FROM purchase_orders WHERE id = ?", (po_id,)).fetchone()
        if not row:
            raise ApprovalError(404, f"Purchase Order {po_id} tidak ditemukan.")
        cur = conn.execute(
            "UPDATE purchase_orders SET status = 'received' WHERE id = ? AND status = 'approved'", (po_id,)
        )
        if cur.rowcount != 1:
            raise ApprovalError(409, f"Barang {po_id} sudah pernah dicatat diterima.")
        items = db.from_json(row["items_json"], [])
        business_date = db.get_meta(conn, "business_date", row["business_date"])
        before_caps = {m["menu_id"]: m for m in inventory.compute_menu_capacities(conn)}
        restocked_ids = {str(it["ingredient_id"]) for it in items}
        for item in items:
            qty = float(item["qty"])
            conn.execute(
                "UPDATE ingredients SET stock = ROUND(stock + ?, 2) WHERE id = ?", (qty, item["ingredient_id"])
            )
            # Stok awal dan akhir naik bersamaan supaya barang masuk tidak terbaca sebagai selisih pemakaian
            conn.execute(
                "UPDATE stock_counts SET opening = ROUND(opening + ?, 2), closing = ROUND(closing + ?, 2), "
                "updated_at = ? WHERE date = ? AND ingredient_id = ?",
                (qty, qty, now, business_date, item["ingredient_id"]),
            )
        after_caps = inventory.compute_menu_capacities(conn)
        affected_menus: list[dict] = []
        for m in after_caps:
            before_p = int(before_caps.get(m["menu_id"], {}).get("max_portions", 0))
            after_p = int(m["max_portions"])
            uses_restocked = any(r["ingredient_id"] in restocked_ids for r in m["recipe"])
            if after_p > before_p or uses_restocked:
                affected_menus.append({
                    "menu_id": m["menu_id"],
                    "nama": m["nama"],
                    "before_portions": before_p,
                    "after_portions": after_p,
                    "added_portions": max(0, after_p - before_p),
                })
        if row["run_id"]:
            _append_step(
                conn,
                row["run_id"],
                kind="decision",
                title=f"Barang diterima: {po_id} ({row['supplier_name']})",
                detail=f"{len(items)} bahan ditambahkan ke stok.",
            )
    return {
        "id": po_id,
        "status": "received",
        "items": items,
        "menu_capacities": after_caps,
        "affected_menus": affected_menus,
    }
