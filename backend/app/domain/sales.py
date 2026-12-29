"""Ringkasan penjualan harian dan perbandingan 7 hari terakhir."""
from __future__ import annotations

import sqlite3
from datetime import date, timedelta

from ..formatting import pct, rp, tanggal


def get_sales_summary(conn: sqlite3.Connection, target_date: str) -> dict:
    rows = conn.execute(
        """
        SELECT t.id, t.date, t.time, t.menu_id, t.product, t.qty, t.amount,
               t.payment_method, t.channel, m.price AS normal_price
        FROM transactions t
        JOIN menu m ON m.id = t.menu_id
        WHERE t.date = ?
        ORDER BY t.time, t.id
        """,
        (target_date,),
    ).fetchall()

    total_tx = len(rows)
    total_portions = sum(int(r["qty"]) for r in rows)
    recorded_rev = sum(int(r["amount"]) for r in rows if r["amount"] is not None)
    missing_amt_count = sum(1 for r in rows if r["amount"] is None or int(r["amount"]) == 0)
    estimated_rev = sum(
        int(r["amount"]) if r["amount"] is not None else int(r["qty"]) * int(r["normal_price"])
        for r in rows
    )
    avg_tx = round(estimated_rev / total_tx) if total_tx else 0

    by_menu: dict[str, dict] = {}
    by_channel: dict[str, dict] = {}
    by_payment: dict[str, dict] = {}

    for r in rows:
        qty = int(r["qty"])
        est = int(r["amount"]) if r["amount"] is not None else qty * int(r["normal_price"])

        m = by_menu.setdefault(
            r["menu_id"],
            {"menu_id": r["menu_id"], "produk": r["product"], "porsi": 0, "omzet_estimasi": 0},
        )
        m["porsi"] += qty
        m["omzet_estimasi"] += est

        ch = by_channel.setdefault(
            r["channel"],
            {"kanal": r["channel"], "transaksi": 0, "porsi": 0, "omzet_estimasi": 0},
        )
        ch["transaksi"] += 1
        ch["porsi"] += qty
        ch["omzet_estimasi"] += est

        pm = by_payment.setdefault(
            r["payment_method"],
            {"metode": r["payment_method"], "transaksi": 0, "porsi": 0, "omzet_estimasi": 0},
        )
        pm["transaksi"] += 1
        pm["porsi"] += qty
        pm["omzet_estimasi"] += est

    top_menu = sorted(by_menu.values(), key=lambda x: (-x["porsi"], x["menu_id"]))[:3]
    for item in top_menu:
        item["omzet_estimasi_teks"] = rp(item["omzet_estimasi"])
        item["porsi_persen"] = pct(item["porsi"], total_portions)

    channels = sorted(by_channel.values(), key=lambda x: -x["omzet_estimasi"])
    for item in channels:
        item["omzet_estimasi_teks"] = rp(item["omzet_estimasi"])
        item["persen"] = pct(item["omzet_estimasi"], estimated_rev)

    payments = sorted(by_payment.values(), key=lambda x: -x["omzet_estimasi"])
    for item in payments:
        item["omzet_estimasi_teks"] = rp(item["omzet_estimasi"])
        item["persen"] = pct(item["omzet_estimasi"], estimated_rev)

    # Perbandingan dengan rata-rata 7 hari sebelumnya
    d = date.fromisoformat(target_date)
    start_7 = (d - timedelta(days=7)).isoformat()
    end_7 = (d - timedelta(days=1)).isoformat()
    prev_rows = conn.execute(
        """
        SELECT t.date,
               SUM(t.qty) AS porsi,
               SUM(COALESCE(t.amount, t.qty * m.price)) AS omzet
        FROM transactions t
        JOIN menu m ON m.id = t.menu_id
        WHERE t.date BETWEEN ? AND ?
        GROUP BY t.date
        """,
        (start_7, end_7),
    ).fetchall()

    if prev_rows:
        avg_porsi_7 = round(sum(int(r["porsi"]) for r in prev_rows) / len(prev_rows), 1)
        avg_omzet_7 = round(sum(int(r["omzet"]) for r in prev_rows) / len(prev_rows))
        diff_porsi_pct = round(100.0 * (total_portions - avg_porsi_7) / avg_porsi_7, 1) if avg_porsi_7 else 0.0
        diff_omzet_pct = round(100.0 * (estimated_rev - avg_omzet_7) / avg_omzet_7, 1) if avg_omzet_7 else 0.0
    else:
        avg_porsi_7, avg_omzet_7, diff_porsi_pct, diff_omzet_pct = 0.0, 0, 0.0, 0.0

    return {
        "tanggal": target_date,
        "tanggal_teks": tanggal(d),
        "jumlah_transaksi": total_tx,
        "total_porsi": total_portions,
        "omzet_tercatat": recorded_rev,
        "omzet_tercatat_teks": rp(recorded_rev),
        "omzet_estimasi": estimated_rev,
        "omzet_estimasi_teks": rp(estimated_rev),
        "transaksi_nominal_kosong": missing_amt_count,
        "rata_rata_transaksi": avg_tx,
        "rata_rata_transaksi_teks": rp(avg_tx),
        "top_menu": top_menu,
        "kanal": channels,
        "pembayaran": payments,
        "perbandingan_7_hari": {
            "hari_pembanding": len(prev_rows),
            "rata_rata_porsi_7h": avg_porsi_7,
            "rata_rata_omzet_7h": avg_omzet_7,
            "rata_rata_omzet_7h_teks": rp(avg_omzet_7),
            "selisih_porsi_persen": diff_porsi_pct,
            "selisih_omzet_persen": diff_omzet_pct,
        },
    }
