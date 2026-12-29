"""Pemeriksaan posisi stok bahan baku saat ini terhadap batas minimum."""
from __future__ import annotations

import sqlite3

from ..formatting import rp


def check_inventory(conn: sqlite3.Connection) -> dict:
    rows = conn.execute(
        """
        SELECT i.id, i.name, i.unit, i.stock, i.min_stock, i.pack_size, i.unit_price,
               i.supplier_id, s.name AS supplier_name
        FROM ingredients i
        JOIN suppliers s ON s.id = i.supplier_id
        ORDER BY i.id
        """
    ).fetchall()

    items: list[dict] = []
    low_count = 0
    for r in rows:
        stock = round(float(r["stock"]), 2)
        min_stock = round(float(r["min_stock"]), 2)
        status = "menipis" if stock <= min_stock else "aman"
        if status == "menipis":
            low_count += 1
        items.append({
            "ingredient_id": r["id"],
            "nama": r["name"],
            "satuan": r["unit"],
            "stok_saat_ini": stock,
            "stok_minimum": min_stock,
            "ukuran_kemasan": float(r["pack_size"]),
            "harga_satuan": int(r["unit_price"]),
            "harga_satuan_teks": rp(int(r["unit_price"])),
            "supplier_id": r["supplier_id"],
            "nama_pemasok": r["supplier_name"],
            "status": status,
        })

    items.sort(key=lambda x: (0 if x["status"] == "menipis" else 1, x["ingredient_id"]))

    return {
        "jumlah_bahan": len(items),
        "jumlah_menipis": low_count,
        "items": items,
    }
