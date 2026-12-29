"""Periode & rekap tutup buku bulanan (akumulasi satu bulan, bukan satu hari)."""
from __future__ import annotations

import re
import sqlite3
from datetime import date, timedelta

from ..formatting import BULAN, rp, tanggal
from . import anomalies, sales

# Mulai tanggal ini bulan berjalan boleh ditutup; sebelumnya yang ditutup adalah bulan lalu.
EARLIEST_CLOSING_DAY = 25

# Nama bulan dalam perintah pemilik: 'tutup buku desember', 'tutup buku bulan lalu', '2026-12'
_MONTH_NAMES = [name.lower() for name in BULAN]
_NAMED_MONTH_RE = re.compile(rf"\b({'|'.join(_MONTH_NAMES)})\b(?:\s+(20\d{{2}}))?")
_ISO_MONTH_RE = re.compile(r"\b(20\d{2})-(0[1-9]|1[0-2])(?:-\d{2})?\b")


def _month_end(d: date) -> date:
    return (d.replace(day=28) + timedelta(days=4)).replace(day=1) - timedelta(days=1)


def _shift_month(first: date, months: int) -> date:
    index = first.year * 12 + first.month - 1 + months
    return date(index // 12, index % 12 + 1, 1)


def requested_month(command: str, business_date: str) -> str | None:
    """Bulan yang disebut pemilik dalam perintah ('Januari', 'bulan ini', 'bulan lalu', 'YYYY-MM-DD')."""
    text = command.lower()
    current = date.fromisoformat(business_date).replace(day=1)
    iso = _ISO_MONTH_RE.search(text)
    if iso:
        return f"{iso.group(1)}-{iso.group(2)}-01"
    named = _NAMED_MONTH_RE.search(text)
    if named:
        month = _MONTH_NAMES.index(named.group(1)) + 1
        if named.group(2):
            return date(int(named.group(2)), month, 1).isoformat()
        # Tanpa tahun: pilih kejadian terdekat (8 Januari 2027: 'Desember' = 2026, 'Februari' = 2027)
        nearest = min(
            (date(current.year + offset, month, 1) for offset in (-1, 0, 1)),
            key=lambda d: abs((d.year - current.year) * 12 + d.month - current.month),
        )
        return nearest.isoformat()
    if re.search(r"\bbulan (lalu|kemarin|sebelumnya)\b", text):
        return _shift_month(current, -1).isoformat()
    if re.search(r"\bbulan (ini|berjalan|sekarang)\b", text):
        return current.isoformat()
    return None


def active_status_month(business_date: str) -> str:
    """Bulan acuan status tutup buku di dasbor (bulan berjalan mulai tgl 25, sebelumnya bulan lalu)."""
    today = date.fromisoformat(business_date)
    current = today.replace(day=1)
    target = current if today.day >= EARLIEST_CLOSING_DAY else _shift_month(current, -1)
    return target.isoformat()[:7]


def resolve_period(business_date: str, requested: str | None = None) -> tuple[date, date]:
    """Tentukan (awal, akhir) periode tutup buku.

    Tanpa `requested`: selalu mengarah ke bulan berjalan (yang baru dibuka mulai tanggal 25).
    Untuk menutup bulan lalu, pemilik harus menyebut nama bulannya atau "bulan lalu".
    Bulan yang lebih lama dari bulan lalu (2 bulan lalu atau lebih) sudah tidak bisa ditutup lagi.
    """
    today = date.fromisoformat(business_date)
    current = today.replace(day=1)
    previous = _shift_month(current, -1)
    current_open = today.day >= EARLIEST_CLOSING_DAY

    start = current if requested is None else date.fromisoformat(requested).replace(day=1)
    label = f"{BULAN[start.month - 1]} {start.year}"
    if start > current:
        raise ValueError(f"Periode {label} belum berjalan, jadi belum bisa ditutup.")
    if start < previous:
        prev_label = f"{BULAN[previous.month - 1]} {previous.year}"
        raise ValueError(
            f"Periode {label} sudah melewati batas waktu tutup buku sehingga tidak bisa ditutup lagi. "
            f"Periode sebelumnya yang masih bisa ditutup hanya bulan lalu ({prev_label})."
        )
    if start == current and not current_open:
        prev_name = BULAN[previous.month - 1]
        prev_label = f"{prev_name} {previous.year}"
        raise ValueError(
            f"Periode {label} masih berjalan (tanggal aktif {tanggal(today)}). "
            f"Tutup buku {label} baru dibuka mulai tanggal {EARLIEST_CLOSING_DAY}. "
            f'Untuk menutup buku bulan lalu, ketik "tutup buku {prev_name}" atau "tutup buku bulan lalu" ({prev_label}).'
        )
    return start, min(_month_end(start), today)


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
