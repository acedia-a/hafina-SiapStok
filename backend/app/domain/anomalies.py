"""Deteksi anomali transaksi harian berbasis aturan yang transparan dan netral."""
from __future__ import annotations

import sqlite3
import statistics

from ..agent.scope_guard import sanitize_data_note
from ..formatting import rp

_SEVERITY_ORDER = {"tinggi": 0, "sedang": 1, "rendah": 2}


def detect_anomalies(conn: sqlite3.Connection, target_date: str) -> dict:
    rows = conn.execute(
        """
        SELECT t.id, t.date, t.time, t.menu_id, t.product, t.qty, t.amount,
               t.payment_method, t.channel, t.note, m.price AS normal_price
        FROM transactions t
        JOIN menu m ON m.id = t.menu_id
        WHERE t.date = ?
        ORDER BY t.time, t.id
        """,
        (target_date,),
    ).fetchall()

    if not rows:
        return {
            "tanggal": target_date,
            "jumlah_anomali": 0,
            "ringkasan_tingkat": {"tinggi": 0, "sedang": 0, "rendah": 0},
            "ringkasan_jenis": {},
            "daftar": [],
        }

    qtys = [int(r["qty"]) for r in rows]
    med_qty = statistics.median(qtys)
    outlier_threshold = max(10, 4 * med_qty)

    seen_keys: dict[tuple, str] = {}
    anomalies: list[dict] = []

    for r in rows:
        tid = r["id"]
        qty = int(r["qty"])
        normal_price = int(r["normal_price"])
        expected = qty * normal_price
        amount = r["amount"]

        # 1. Nominal kosong / 0
        if amount is None or int(amount) == 0:
            anomalies.append({
                "transaction_id": tid,
                "jam": r["time"],
                "produk": r["product"],
                "qty": qty,
                "nominal_tercatat": None,
                "nominal_normal": expected,
                "nominal_normal_teks": rp(expected),
                "metode": r["payment_method"],
                "jenis": "missing_amount",
                "label_jenis": "Nominal belum tercatat",
                "tingkat": "sedang",
                "detail": (
                    f"Nominal transaksi {tid} ({r['product']}, {qty} porsi, {r['payment_method']}) "
                    f"belum tercatat; estimasi harga normal {rp(expected)}. "
                    "Disarankan mencocokkan mutasi pembayaran sebelum tutup buku."
                ),
            })
        else:
            amt_int = int(amount)
            # 2. Selisih harga > 15%
            if expected > 0 and abs(amt_int - expected) / expected > 0.15:
                diff_pct = round(100.0 * abs(amt_int - expected) / expected, 1)
                anomalies.append({
                    "transaction_id": tid,
                    "jam": r["time"],
                    "produk": r["product"],
                    "qty": qty,
                    "nominal_tercatat": amt_int,
                    "nominal_tercatat_teks": rp(amt_int),
                    "nominal_normal": expected,
                    "nominal_normal_teks": rp(expected),
                    "selisih_persen": diff_pct,
                    "metode": r["payment_method"],
                    "jenis": "price_mismatch",
                    "label_jenis": "Selisih harga",
                    "tingkat": "tinggi",
                    "detail": (
                        f"Transaksi {tid} ({qty} porsi {r['product']}) tercatat {rp(amt_int)}, "
                        f"berbeda {diff_pct}% dari harga normal {rp(expected)}. "
                        "Perlu pengecekan apakah ada promo khusus atau salah input nominal."
                    ),
                })

        # 3. Duplikasi transaksi (kejadian ke-2 dst dengan tanda tangan identik)
        sig = (r["time"], r["menu_id"], qty, amount, r["payment_method"])
        if sig in seen_keys:
            first_id = seen_keys[sig]
            anomalies.append({
                "transaction_id": tid,
                "referensi_id": first_id,
                "jam": r["time"],
                "produk": r["product"],
                "qty": qty,
                "nominal_tercatat": int(amount) if amount is not None else None,
                "nominal_tercatat_teks": rp(int(amount)) if amount is not None else "-",
                "metode": r["payment_method"],
                "jenis": "duplicate",
                "label_jenis": "Indikasi duplikasi",
                "tingkat": "sedang",
                "detail": (
                    f"Transaksi {tid} memiliki waktu ({r['time']}), menu ({r['product']}), "
                    f"jumlah ({qty} porsi), dan metode bayar ({r['payment_method']}) yang identik "
                    f"dengan {first_id}. Perlu konfirmasi apakah pesanan memang dua kali."
                ),
            })
        else:
            seen_keys[sig] = tid

        # 4. Jumlah pesanan jauh di atas kebiasaan
        if qty >= outlier_threshold:
            safe_note = sanitize_data_note(r["note"])
            note_txt = f" dengan catatan '{safe_note}'" if safe_note else ""
            amt_disp = rp(int(amount)) if amount is not None else rp(expected)
            anomalies.append({
                "transaction_id": tid,
                "jam": r["time"],
                "produk": r["product"],
                "qty": qty,
                "nominal_tercatat": int(amount) if amount is not None else None,
                "nominal_tercatat_teks": amt_disp,
                "metode": r["payment_method"],
                "jenis": "qty_outlier",
                "label_jenis": "Pesanan jumlah besar",
                "tingkat": "rendah",
                "detail": (
                    f"Transaksi {tid} mencatat {qty} porsi {r['product']} ({amt_disp}){note_txt}, "
                    f"jauh di atas median harian ({int(med_qty)} porsi). "
                    "Bisa jadi pesanan rombongan yang wajar; cukup konfirmasi singkat."
                ),
            })

    anomalies.sort(key=lambda a: (_SEVERITY_ORDER.get(a["tingkat"], 9), a["jam"], a["transaction_id"]))

    by_sev = {"tinggi": 0, "sedang": 0, "rendah": 0}
    by_kind: dict[str, int] = {}
    for a in anomalies:
        by_sev[a["tingkat"]] = by_sev.get(a["tingkat"], 0) + 1
        by_kind[a["jenis"]] = by_kind.get(a["jenis"], 0) + 1

    return {
        "tanggal": target_date,
        "jumlah_anomali": len(anomalies),
        "ringkasan_tingkat": by_sev,
        "ringkasan_jenis": by_kind,
        "daftar": anomalies,
    }
