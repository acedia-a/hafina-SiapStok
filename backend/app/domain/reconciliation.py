"""Rekonsiliasi stok fisik terhadap pemakaian resep teoretis per bahan baku."""
from __future__ import annotations

import sqlite3

_TOLERANCE_PCT = 5.0


def reconcile_stock(conn: sqlite3.Connection, target_date: str) -> dict:
    counts = conn.execute(
        """
        SELECT sc.ingredient_id, sc.opening, sc.closing, sc.updated_at,
               i.name, i.unit
        FROM stock_counts sc
        JOIN ingredients i ON i.id = sc.ingredient_id
        WHERE sc.date = ?
        ORDER BY i.id
        """,
        (target_date,),
    ).fetchall()

    if not counts:
        return {
            "tanggal": target_date,
            "ada_hitung_stok": False,
            "jumlah_bahan": 0,
            "jumlah_selisih": 0,
            "toleransi_persen": _TOLERANCE_PCT,
            "items": [],
            "catatan": "Belum ada catatan hitung stok fisik untuk tanggal ini; rekonsiliasi stok dilewati.",
        }

    usage_rows = conn.execute(
        """
        SELECT r.ingredient_id, SUM(t.qty * r.qty_per_portion) AS expected_usage
        FROM transactions t
        JOIN recipes r ON r.menu_id = t.menu_id
        WHERE t.date = ? AND COALESCE(t.ingredients_deducted, 1) = 1
        GROUP BY r.ingredient_id
        """,
        (target_date,),
    ).fetchall()
    expected_map = {r["ingredient_id"]: float(r["expected_usage"] or 0.0) for r in usage_rows}
    prod_rows = conn.execute(
        """
        SELECT r.ingredient_id, SUM(p.qty * r.qty_per_portion) AS prod_usage
        FROM production_logs p
        JOIN recipes r ON r.menu_id = p.menu_id
        WHERE p.date = ?
        GROUP BY r.ingredient_id
        """,
        (target_date,),
    ).fetchall()
    for r in prod_rows:
        iid = r["ingredient_id"]
        expected_map[iid] = expected_map.get(iid, 0.0) + float(r["prod_usage"] or 0.0)
    loss_rows = conn.execute(
        """
        SELECT ingredient_id, SUM(qty) AS loss_qty
        FROM ingredient_losses
        WHERE date = ?
        GROUP BY ingredient_id
        """,
        (target_date,),
    ).fetchall()
    for r in loss_rows:
        iid = r["ingredient_id"]
        expected_map[iid] = expected_map.get(iid, 0.0) + float(r["loss_qty"] or 0.0)

    items: list[dict] = []
    selisih_count = 0
    for c in counts:
        iid = c["ingredient_id"]
        opening = round(float(c["opening"]), 2)
        closing = round(float(c["closing"]), 2)
        actual_used = round(opening - closing, 2)
        expected = round(expected_map.get(iid, 0.0), 2)
        diff = round(actual_used - expected, 2)

        if expected > 0:
            diff_pct = round(100.0 * diff / expected, 1)
        elif abs(diff) < 1e-6:
            diff_pct = 0.0
        else:
            diff_pct = 100.0

        status = "cocok" if abs(diff_pct) <= _TOLERANCE_PCT else "selisih"
        if status == "selisih":
            selisih_count += 1
            arah = "lebih besar" if diff > 0 else "lebih kecil"
            catatan = (
                f"Pemakaian fisik {c['name']} {arah} {abs(diff)} {c['unit']} "
                f"({abs(diff_pct)}%) dibanding hitungan resep. "
                "Disarankan memeriksa konsistensi takaran, bahan susut/rusak, atau catatan pesanan."
            )
        else:
            catatan = "Pemakaian fisik berada dalam batas toleransi 5% terhadap hitungan resep."

        items.append({
            "ingredient_id": iid,
            "nama": c["name"],
            "satuan": c["unit"],
            "stok_awal": opening,
            "stok_akhir": closing,
            "pemakaian_aktual": actual_used,
            "pemakaian_teoretis": expected,
            "selisih": diff,
            "selisih_persen": diff_pct,
            "status": status,
            "catatan": catatan,
        })

    if selisih_count:
        summary_note = (
            f"Ditemukan {selisih_count} bahan dengan selisih pemakaian di atas toleransi 5%. "
            "Semua temuan bersifat indikasi audit operasional untuk diperiksa bersama tim dapur."
        )
    else:
        summary_note = "Seluruh bahan baku berada dalam batas toleransi 5% dibanding hitungan resep."

    return {
        "tanggal": target_date,
        "ada_hitung_stok": True,
        "jumlah_bahan": len(items),
        "jumlah_selisih": selisih_count,
        "toleransi_persen": _TOLERANCE_PCT,
        "items": items,
        "catatan": summary_note,
    }
