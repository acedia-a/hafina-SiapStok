"""Jadwal dan rekap tutup buku bulanan (akumulasi satu bulan, bukan satu hari)."""
from __future__ import annotations

import sqlite3
from datetime import date

from ..formatting import BULAN, rp, tanggal
from . import anomalies, sales

# Tutup buku hanya dibuka mulai tanggal ini sampai hari terakhir bulan (25 s.d. 31)
EARLIEST_CLOSING_DAY = 25


def current_period(business_date: str) -> tuple[date, date]:
    """Periode bulan berjalan. Memunculkan ValueError bila tanggal aktif belum masuk jadwal."""
    today = date.fromisoformat(business_date)
    if today.day < EARLIEST_CLOSING_DAY:
        raise ValueError(
            f"Tutup buku hanya bisa dilakukan di akhir bulan (tanggal {EARLIEST_CLOSING_DAY} s.d. 31). "
            f"Tanggal aktif sekarang {tanggal(today)}."
        )
    return today.replace(day=1), today


def monthly_summary(conn: sqlite3.Connection, start: date, end: date) -> dict:
    """Jumlahkan penjualan & anomali seluruh hari pada periode."""
    days = [
        r["date"]
        for r in conn.execute(
            "SELECT DISTINCT date FROM transactions WHERE date BETWEEN ? AND ? ORDER BY date",
            (start.isoformat(), end.isoformat()),
        )
    ]
    total = {"transaksi": 0, "porsi": 0, "tercatat": 0, "estimasi": 0, "kosong": 0}
    severity = {"tinggi": 0, "sedang": 0, "rendah": 0}
    found: list[dict] = []
    for day in days:
        s = sales.get_sales_summary(conn, day)
        total["transaksi"] += s["jumlah_transaksi"]
        total["porsi"] += s["total_porsi"]
        total["tercatat"] += s["omzet_tercatat"]
        total["estimasi"] += s["omzet_estimasi"]
        total["kosong"] += s["transaksi_nominal_kosong"]
        a = anomalies.detect_anomalies(conn, day)
        found += a["daftar"]
        for level, n in a["ringkasan_tingkat"].items():
            severity[level] += n
    found.sort(key=lambda x: ("tinggi", "sedang", "rendah").index(x["tingkat"]))

    top = conn.execute(
        """
        SELECT t.menu_id, m.name AS produk, SUM(t.qty) AS porsi,
               SUM(COALESCE(t.amount, t.qty * m.price)) AS omzet
        FROM transactions t JOIN menu m ON m.id = t.menu_id
        WHERE t.date BETWEEN ? AND ?
        GROUP BY t.menu_id, m.name ORDER BY porsi DESC, t.menu_id LIMIT 3
        """,
        (start.isoformat(), end.isoformat()),
    ).fetchall()

    return {
        "label": f"{BULAN[start.month - 1]} {start.year}",
        "jumlah_hari": len(days),
        "jumlah_transaksi": total["transaksi"],
        "total_porsi": total["porsi"],
        "omzet_tercatat": total["tercatat"],
        "omzet_tercatat_teks": rp(total["tercatat"]),
        "omzet_estimasi": total["estimasi"],
        "omzet_estimasi_teks": rp(total["estimasi"]),
        "transaksi_nominal_kosong": total["kosong"],
        "jumlah_anomali": len(found),
        "ringkasan_tingkat": severity,
        "anomali": found,
        "top_menu": [
            {"menu_id": r["menu_id"], "produk": r["produk"], "porsi": int(r["porsi"]),
             "omzet_estimasi": int(r["omzet"]), "omzet_estimasi_teks": rp(int(r["omzet"]))}
            for r in top
        ],
    }
