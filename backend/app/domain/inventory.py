"""Pemeriksaan posisi stok bahan baku saat ini terhadap batas minimum dan kapasitas menu."""
from __future__ import annotations

import math
import sqlite3

from ..formatting import rp


def compute_menu_capacities(conn: sqlite3.Connection) -> list[dict]:
    """Hitung estimasi maksimal porsi setiap menu berdasarkan sisa stok bahan baku saat ini."""
    menus = conn.execute("SELECT id, name FROM menu WHERE active = 1 ORDER BY id").fetchall()
    recipe_rows = conn.execute(
        """
        SELECT r.menu_id, r.ingredient_id, r.qty_per_portion,
               i.name AS ingredient_name, i.unit, i.stock
        FROM recipes r
        JOIN ingredients i ON i.id = r.ingredient_id
        ORDER BY r.menu_id, r.ingredient_id
        """
    ).fetchall()
    by_menu: dict[str, list[sqlite3.Row]] = {}
    for row in recipe_rows:
        by_menu.setdefault(row["menu_id"], []).append(row)

    capacities: list[dict] = []
    for m in menus:
        rows = by_menu.get(m["id"], [])
        if not rows:
            continue
        max_portions: int | None = None
        limiting: dict | None = None
        recipe_list: list[dict] = []
        for r in rows:
            qty = float(r["qty_per_portion"])
            stock = max(0.0, float(r["stock"]))
            if qty <= 0:
                continue
            possible = max(0, math.floor((stock + 1e-9) / qty))
            recipe_list.append({
                "ingredient_id": r["ingredient_id"],
                "nama": r["ingredient_name"],
                "takaran": round(qty, 3),
                "satuan": r["unit"],
                "stok_saat_ini": round(stock, 2),
                "cukup_untuk": possible,
            })
            if max_portions is None or possible < max_portions:
                max_portions = possible
                limiting = {
                    "ingredient_id": r["ingredient_id"],
                    "nama": r["ingredient_name"],
                    "stok_saat_ini": round(stock, 2),
                    "satuan": r["unit"],
                    "takaran": round(qty, 3),
                }
        if max_portions is None:
            continue
        capacities.append({
            "menu_id": m["id"],
            "nama": m["name"],
            "max_portions": max_portions,
            "limiting_ingredient": limiting,
            "recipe": recipe_list,
        })
    return capacities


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
