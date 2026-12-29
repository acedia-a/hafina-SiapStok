"""Registrasi 10 tool agen SiapStok dan proteksi gerbang persetujuan."""
from __future__ import annotations

import json
import sqlite3
from dataclasses import dataclass
from typing import Any, Callable

from pydantic import BaseModel

from .. import db
from ..domain import anomalies, closing, inventory, reconciliation, restock, sales
from ..formatting import BULAN, rp, tanggal
from ..schemas import (
    CalculateRestockArgs,
    CreatePlanArgs,
    DateArgs,
    EmptyArgs,
    ForecastDemandArgs,
    ProposeDailyClosingArgs,
    ProposePurchaseOrderArgs,
)


@dataclass
class ToolContext:
    run_id: str
    business_date: str
    safety_pct: float = 15.0


@dataclass(frozen=True)
class ToolSpec:
    name: str
    description: str
    args_model: type[BaseModel]
    handler: Callable[[sqlite3.Connection, ToolContext, BaseModel], dict]
    critical: bool = False


def _pydantic_to_openai_params(model: type[BaseModel]) -> dict:
    raw = model.model_json_schema()
    props = {}
    for k, v in raw.get("properties", {}).items():
        clean = {pk: pv for pk, pv in v.items() if pk not in ("title",)}
        if "anyOf" in clean:
            non_null = [t for t in clean["anyOf"] if t.get("type") != "null"]
            if non_null:
                merged = dict(non_null[0])
                if "description" in clean:
                    merged["description"] = clean["description"]
                if "default" in clean:
                    merged["default"] = clean["default"]
                clean = merged
        props[k] = clean
    return {
        "type": "object",
        "properties": props,
        "required": raw.get("required", []),
    }


def _handle_create_plan(conn: sqlite3.Connection, ctx: ToolContext, args: CreatePlanArgs) -> dict:
    clean_steps = [s.strip() for s in args.steps if s.strip()][:10]
    conn.execute(
        "UPDATE agent_runs SET plan_json = ?, updated_at = ? WHERE id = ?",
        (db.to_json(clean_steps), db.now_iso(), ctx.run_id),
    )
    return {"plan": clean_steps, "jumlah_langkah": len(clean_steps)}


def _handle_sales(conn: sqlite3.Connection, ctx: ToolContext, args: DateArgs) -> dict:
    return sales.get_sales_summary(conn, args.date or ctx.business_date)


def _handle_anomalies(conn: sqlite3.Connection, ctx: ToolContext, args: DateArgs) -> dict:
    return anomalies.detect_anomalies(conn, args.date or ctx.business_date)


def _handle_reconcile(conn: sqlite3.Connection, ctx: ToolContext, args: DateArgs) -> dict:
    return reconciliation.reconcile_stock(conn, args.date or ctx.business_date)


def _handle_forecast(conn: sqlite3.Connection, ctx: ToolContext, args: ForecastDemandArgs) -> dict:
    return restock.forecast_demand(conn, ctx.business_date, days=args.days)


def _handle_inventory(conn: sqlite3.Connection, ctx: ToolContext, args: EmptyArgs) -> dict:
    return inventory.check_inventory(conn)


_CATEGORY_LABELS: dict[str, str] = {
    "kue_oleh_oleh": "Kue & Oleh-oleh",
    "gorengan": "Gorengan",
    "minuman": "Minuman",
    "makanan_ringan": "Makanan Ringan",
    "makanan": "Makanan",
    "tambahan": "Tambahan",
}


def _handle_menu_catalog(conn: sqlite3.Connection, ctx: ToolContext, args: EmptyArgs) -> dict:
    rows = conn.execute(
        "SELECT id, name, price, category FROM menu WHERE active = 1 ORDER BY id"
    ).fetchall()
    caps = {m["menu_id"]: m for m in inventory.compute_menu_capacities(conn)}
    items = []
    for r in rows:
        cap_info = caps.get(r["id"])
        cat_raw = str(r["category"] or "").strip().lower()
        items.append({
            "nama": r["name"],
            "kategori": _CATEGORY_LABELS.get(cat_raw, cat_raw.replace("_", " ").title() or "Umum"),
            "harga": int(r["price"]),
            "harga_teks": rp(int(r["price"])),
            "kapasitas_bahan_porsi": int(cap_info["max_portions"]) if cap_info else None,
        })
    return {
        "jumlah_menu": len(items),
        "daftar_menu": items,
    }


def _handle_restock(conn: sqlite3.Connection, ctx: ToolContext, args: CalculateRestockArgs) -> dict:
    return restock.calculate_restock(conn, ctx.business_date, safety_pct=args.safety_pct, days=args.days)


def _handle_propose_closing(
    conn: sqlite3.Connection, ctx: ToolContext, args: ProposeDailyClosingArgs
) -> dict:
    """Bangun usulan tutup buku satu bulan penuh (1x per bulan)."""
    run = conn.execute("SELECT command FROM agent_runs WHERE id = ?", (ctx.run_id,)).fetchone()
    if run is not None:
        requested = closing.requested_month(run["command"], ctx.business_date)
    else:
        requested = args.date if args.date else None
    try:
        start, end = closing.resolve_period(ctx.business_date, requested)
    except ValueError as e:
        return {"status": "di_luar_jadwal", "alasan": str(e)}
    target_date = end.isoformat()

    year_month = target_date[:7]
    month_label = f"{BULAN[start.month - 1]} {start.year}"
    already_closed = conn.execute(
        "SELECT business_date, closed_at FROM daily_closings "
        "WHERE substr(business_date, 1, 7) = ? ORDER BY closed_at DESC LIMIT 1",
        (year_month,),
    ).fetchone()
    if already_closed:
        return {
            "status": "sudah_ditutup",
            "alasan": f"Tutup buku {month_label} sudah dilakukan. Setiap bulan hanya bisa ditutup 1 kali.",
        }

    existing_rows = conn.execute(
        "SELECT id, title, summary, payload_json FROM approvals "
        "WHERE kind = 'daily_closing' AND status = 'pending' ORDER BY created_at DESC"
    ).fetchall()
    for existing in existing_rows:
        existing_payload = db.from_json(existing["payload_json"], {})
        existing_month = existing_payload.get("closing_month") or str(existing_payload.get("business_date", ""))[:7]
        if existing_month == year_month:
            return {
                "status": "menunggu_persetujuan",
                "approval_id": existing["id"],
                "title": existing["title"],
                "summary": existing["summary"],
                "duplikat_dilewati": True,
                "alasan": f"Usulan tutup buku {month_label} sudah ada di antrean Persetujuan dan menunggu keputusan Anda.",
            }

    m = closing.monthly_summary(conn, start, end)
    if m["jumlah_transaksi"] == 0:
        return {"status": "di_luar_jadwal", "alasan": f"Tidak ada transaksi pada {month_label}."}
    r = reconciliation.reconcile_stock(conn, target_date)
    stok_teks = (
        f"{r['jumlah_selisih']} selisih stok" if r["ada_hitung_stok"] else "stok fisik akhir periode belum dihitung"
    )

    payload = {
        "business_date": target_date,
        "closing_month": year_month,
        "period_start": start.isoformat(),
        "period_end": target_date,
        "days_count": m["jumlah_hari"],
        "tanggal_teks": f"{tanggal(start)} – {tanggal(end)}",
        "total_transactions": m["jumlah_transaksi"],
        "total_portions": m["total_porsi"],
        "recorded_revenue": m["omzet_tercatat"],
        "recorded_revenue_teks": m["omzet_tercatat_teks"],
        "estimated_revenue": m["omzet_estimasi"],
        "estimated_revenue_teks": m["omzet_estimasi_teks"],
        "missing_amount_count": m["transaksi_nominal_kosong"],
        "anomalies_count": m["jumlah_anomali"],
        "anomalies_by_severity": m["ringkasan_tingkat"],
        "anomalies_preview": m["anomali"][:6],
        "stock_counted": r["ada_hitung_stok"],
        "stock_issues_count": r["jumlah_selisih"],
        "stock_issues": [it for it in r["items"] if it["status"] == "selisih"],
        "top_menu": m["top_menu"],
        "note": (args.note or "").strip(),
    }

    period_days = (end - start).days + 1
    cakupan = f" (ada transaksi di {m['jumlah_hari']} dari {period_days} hari)" if m["jumlah_hari"] < period_days else ""
    apv_id = db.new_approval_id()
    title = f"Tutup Buku Bulanan ({month_label})"
    summary = (
        f"Periode {payload['tanggal_teks']}{cakupan}: {m['jumlah_transaksi']} transaksi ({m['total_porsi']} porsi), "
        f"omzet estimasi {m['omzet_estimasi_teks']} (tercatat {m['omzet_tercatat_teks']}), "
        f"{m['jumlah_anomali']} catatan transaksi, {stok_teks}."
    )

    conn.execute(
        """
        INSERT INTO approvals (id, run_id, kind, title, summary, status, payload_json, created_at)
        VALUES (?, ?, 'daily_closing', ?, ?, 'pending', ?, ?)
        """,
        (apv_id, ctx.run_id, title, summary, db.to_json(payload), db.now_iso()),
    )
    return {
        "status": "menunggu_persetujuan",
        "approval_id": apv_id,
        "kind": "daily_closing",
        "title": title,
        "summary": summary,
        "total_transactions": m["jumlah_transaksi"],
        "total_portions": m["total_porsi"],
        "recorded_revenue": m["omzet_tercatat"],
        "estimated_revenue": m["omzet_estimasi"],
        "estimated_revenue_teks": m["omzet_estimasi_teks"],
        "anomalies_count": m["jumlah_anomali"],
        "stock_issues_count": r["jumlah_selisih"],
    }


def _handle_propose_po(
    conn: sqlite3.Connection, ctx: ToolContext, args: ProposePurchaseOrderArgs
) -> dict:
    """Bangun usulan Purchase Order dari hitungan server (Anti-spam: cegah PO pending ganda)."""
    sup_id = args.supplier_id.strip().upper()

    existing_rows = conn.execute(
        "SELECT id, title, summary, payload_json FROM approvals "
        "WHERE kind = 'purchase_order' AND status = 'pending'"
    ).fetchall()
    for row in existing_rows:
        p = db.from_json(row["payload_json"], {})
        if str(p.get("supplier_id", "")).upper() == sup_id:
            return {
                "status": "menunggu_persetujuan",
                "approval_id": row["id"],
                "supplier_id": sup_id,
                "title": row["title"],
                "summary": row["summary"],
                "duplikat_dilewati": True,
                "alasan": "Usulan pesanan untuk pemasok ini sudah ada di antrean Persetujuan.",
            }

    plan = restock.calculate_restock(
        conn, ctx.business_date, safety_pct=args.safety_pct, days=args.days
    )
    if "error" in plan:
        return {"status": "dilewati", "alasan": plan["error"]}

    supplier_group = next(
        (s for s in plan["per_pemasok"] if s["supplier_id"].upper() == sup_id), None
    )
    if not supplier_group:
        return {
            "status": "dilewati",
            "supplier_id": sup_id,
            "alasan": f"Tidak ada bahan yang perlu dipesan dari pemasok {sup_id} saat ini.",
        }

    payload = {
        "supplier_id": supplier_group["supplier_id"],
        "supplier_name": supplier_group["nama_pemasok"],
        "contact": supplier_group["kontak"],
        "lead_time_days": supplier_group["lead_time_days"],
        "business_date": ctx.business_date,
        "safety_pct": args.safety_pct,
        "days": args.days,
        "items": supplier_group["items"],
        "total_amount": supplier_group["total_estimasi"],
        "total_amount_teks": supplier_group["total_estimasi_teks"],
        "note": (args.note or f"Pesanan restok untuk persiapan {args.days} hari ke depan.").strip(),
    }

    apv_id = db.new_approval_id()
    title = f"Purchase Order: {supplier_group['nama_pemasok']}"
    item_names = ", ".join(f"{it['nama']} ({it['qty']} {it['satuan']})" for it in supplier_group["items"])
    summary = (
        f"{len(supplier_group['items'])} bahan ({item_names}) — "
        f"estimasi {supplier_group['total_estimasi_teks']}."
    )

    conn.execute(
        """
        INSERT INTO approvals (id, run_id, kind, title, summary, status, payload_json, created_at)
        VALUES (?, ?, 'purchase_order', ?, ?, 'pending', ?, ?)
        """,
        (apv_id, ctx.run_id, title, summary, db.to_json(payload), db.now_iso()),
    )
    return {
        "status": "menunggu_persetujuan",
        "approval_id": apv_id,
        "kind": "purchase_order",
        "supplier_id": supplier_group["supplier_id"],
        "supplier_name": supplier_group["nama_pemasok"],
        "jumlah_item": len(supplier_group["items"]),
        "total_amount": supplier_group["total_estimasi"],
        "total_amount_teks": rp(supplier_group["total_estimasi"]),
        "summary": summary,
    }


TOOLS: dict[str, ToolSpec] = {
    "create_plan": ToolSpec(
        name="create_plan",
        description="Catat rencana langkah kerja agen secara eksplisit sebelum menjalankan analisis atau aksi.",
        args_model=CreatePlanArgs,
        handler=_handle_create_plan,
    ),
    "get_sales_summary": ToolSpec(
        name="get_sales_summary",
        description="Ambil ringkasan penjualan harian (transaksi, porsi, omzet tercatat & estimasi, menu terlaris, kanal, perbandingan 7 hari).",
        args_model=DateArgs,
        handler=_handle_sales,
    ),
    "detect_transaction_anomalies": ToolSpec(
        name="detect_transaction_anomalies",
        description="Deteksi anomali transaksi harian: nominal kosong, selisih harga >15%, indikasi duplikasi, dan pesanan jumlah besar.",
        args_model=DateArgs,
        handler=_handle_anomalies,
    ),
    "reconcile_stock": ToolSpec(
        name="reconcile_stock",
        description="Bandingkan pemakaian stok fisik harian dengan pemakaian teoretis berdasarkan resep tiap bahan baku (toleransi 5%).",
        args_model=DateArgs,
        handler=_handle_reconcile,
    ),
    "forecast_demand": ToolSpec(
        name="forecast_demand",
        description="Prediksi permintaan porsi dan omzet untuk 1-7 hari ke depan menggunakan model Machine Learning Random Forest.",
        args_model=ForecastDemandArgs,
        handler=_handle_forecast,
    ),
    "check_inventory": ToolSpec(
        name="check_inventory",
        description="Periksa posisi stok seluruh bahan baku saat ini terhadap stok minimum dan status aman/menipis.",
        args_model=EmptyArgs,
        handler=_handle_inventory,
    ),
    "get_menu_catalog": ToolSpec(
        name="get_menu_catalog",
        description="Ambil daftar lengkap oleh-oleh, kue, makanan, dan minuman yang aktif dijual di Toko Hafina beserta harga, kategori, dan kapasitas bahan baku.",
        args_model=EmptyArgs,
        handler=_handle_menu_catalog,
    ),
    "calculate_restock": ToolSpec(
        name="calculate_restock",
        description="Hitung jumlah pembelian bahan baku berdasarkan prediksi permintaan, safety stock, kemasan minimum, dikelompokkan per pemasok.",
        args_model=CalculateRestockArgs,
        handler=_handle_restock,
    ),
    "propose_daily_closing": ToolSpec(
        name="propose_daily_closing",
        description="Ajukan draf Tutup Buku Bulanan ke gerbang persetujuan pemilik (HITL). Merekap satu bulan penuh, 1 kali per bulan. Tanpa menyebut bulan berarti bulan berjalan (dibuka mulai tanggal 25); untuk menutup bulan lalu pemilik harus menyebut nama bulannya atau 'bulan lalu'. Bulan yang lebih lama dari bulan lalu sudah tidak bisa ditutup lagi. TIDAK boleh dipanggil kecuali pemilik meminta tutup buku secara eksplisit.",
        args_model=ProposeDailyClosingArgs,
        handler=_handle_propose_closing,
        critical=True,
    ),
    "propose_purchase_order": ToolSpec(
        name="propose_purchase_order",
        description="Ajukan draf Purchase Order untuk satu pemasok (mis. S01, S02, S03) ke gerbang persetujuan pemilik (HITL). TIDAK langsung dikirim sebelum disetujui.",
        args_model=ProposePurchaseOrderArgs,
        handler=_handle_propose_po,
        critical=True,
    ),
}


def tool_specs() -> list[dict]:
    """Daftar spesifikasi tool dalam format OpenAI function calling."""
    return [
        {
            "type": "function",
            "function": {
                "name": spec.name,
                "description": spec.description,
                "parameters": _pydantic_to_openai_params(spec.args_model),
            },
        }
        for spec in TOOLS.values()
    ]


def execute_tool(
    conn: sqlite3.Connection,
    ctx: ToolContext,
    name: str,
    raw_args: dict[str, Any] | str | None,
) -> tuple[dict, dict]:
    """Validasi argumen dengan Pydantic dan jalankan tool. Mengembalikan (parsed_args, result)."""
    if name not in TOOLS:
        raise ValueError(f"Tool tidak dikenal: {name}")
    spec = TOOLS[name]
    if isinstance(raw_args, str):
        parsed_raw = json.loads(raw_args) if raw_args.strip() else {}
    else:
        parsed_raw = raw_args or {}
    args_obj = spec.args_model(**parsed_raw)
    result = spec.handler(conn, ctx, args_obj)
    return args_obj.model_dump(), result


def _trim_obj(obj: Any, max_list: int = 10) -> Any:
    if isinstance(obj, list):
        if len(obj) > max_list:
            return [_trim_obj(x, max_list) for x in obj[:max_list]] + [
                {"_terpotong": f"... (+{len(obj) - max_list} item lainnya)"}
            ]
        return [_trim_obj(x, max_list) for x in obj]
    if isinstance(obj, dict):
        return {k: _trim_obj(v, max_list) for k, v in obj.items()}
    return obj


def compact_for_llm(result: dict, max_chars: int = 6000) -> str:
    """Ringkas hasil tool agar tetap aman dalam konteks LLM (<= 6000 karakter)."""
    trimmed = _trim_obj(result, max_list=25)
    text = json.dumps(trimmed, ensure_ascii=False, default=str)
    if len(text) <= max_chars:
        return text
    trimmed = _trim_obj(result, max_list=8)
    text = json.dumps(trimmed, ensure_ascii=False, default=str)
    if len(text) <= max_chars:
        return text
    return text[: max_chars - 32] + '..."_terpotong":true}'
