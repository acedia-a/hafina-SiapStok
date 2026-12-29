"""Prediksi permintaan harian (ML Random Forest) dan kalkulasi rencana belanja (restock)."""
from __future__ import annotations

import math
import sqlite3
from datetime import date, timedelta

from .. import db
from ..forecasting import predict_days
from ..formatting import rp
from ..schemas import Transaction
from ..seed import FORECAST_MENU


def _load_transactions_up_to(conn: sqlite3.Connection, business_date: str) -> list[Transaction]:
    rows = conn.execute(
        """
        SELECT id, date, product, qty, amount, payment_method, channel, note
        FROM transactions
        WHERE date <= ?
        ORDER BY date, time, id
        """,
        (business_date,),
    ).fetchall()
    return [
        Transaction(
            transaction_id=r["id"],
            date=date.fromisoformat(r["date"]),
            product=r["product"],
            qty=int(r["qty"]),
            amount=int(r["amount"]) if r["amount"] is not None else None,
            payment_method=r["payment_method"],
            channel=r["channel"],
            note=r["note"],
        )
        for r in rows
    ]


def _menu_share_14d(conn: sqlite3.Connection, business_date: str) -> dict[str, dict]:
    end_d = date.fromisoformat(business_date)
    start_d = (end_d - timedelta(days=13)).isoformat()
    rows = conn.execute(
        """
        SELECT t.menu_id, m.name, SUM(t.qty) AS total_qty
        FROM transactions t
        JOIN menu m ON m.id = t.menu_id
        WHERE t.date BETWEEN ? AND ?
        GROUP BY t.menu_id, m.name
        """,
        (start_d, business_date),
    ).fetchall()
    grand = sum(int(r["total_qty"]) for r in rows)
    if grand <= 0:
        return {}
    return {
        r["menu_id"]: {
            "menu_id": r["menu_id"],
            "produk": r["name"],
            "porsi_14h": int(r["total_qty"]),
            "proporsi": round(int(r["total_qty"]) / grand, 4),
        }
        for r in rows
    }


def on_order_quantities(conn: sqlite3.Connection) -> dict[str, float]:
    """Jumlah bahan pada PO yang sudah disetujui tetapi barangnya belum diterima."""
    totals: dict[str, float] = {}
    for row in conn.execute("SELECT items_json FROM purchase_orders WHERE status = 'approved'"):
        for item in db.from_json(row["items_json"], []):
            iid = str(item["ingredient_id"])
            totals[iid] = totals.get(iid, 0.0) + float(item["qty"])
    return totals


def forecast_demand(
    conn: sqlite3.Connection, business_date: str, days: int = 1, max_days: int = 7
) -> dict:
    days = max(1, min(int(days), max_days))
    txs = _load_transactions_up_to(conn, business_date)
    raw = predict_days(txs, FORECAST_MENU, days=days)
    if "error" in raw:
        return raw

    shares = _menu_share_14d(conn, business_date)
    preds = []
    for p in raw["prediksi"]:
        p_copy = dict(p)
        p_copy["prediksi_omzet_teks"] = rp(p_copy["prediksi_omzet"])
        preds.append(p_copy)

    total_porsi = sum(int(p["prediksi_porsi"]) for p in preds)
    total_omzet = sum(int(p["prediksi_omzet"]) for p in preds)

    menu_proj = [
        {
            "menu_id": mid,
            "produk": info["produk"],
            "proporsi_persen": round(info["proporsi"] * 100, 1),
            "estimasi_porsi": round(total_porsi * info["proporsi"], 1),
        }
        for mid, info in sorted(shares.items(), key=lambda kv: -kv[1]["proporsi"])
    ]

    return {
        "tanggal_acuan": business_date,
        "horizon_hari": days,
        "metode": raw["metode"],
        "data_historis_hari": raw["data_historis_hari"],
        "mae_tipe": raw["mae_tipe"],
        "mae_porsi": raw["mae_porsi"],
        "mae_omzet": raw["mae_omzet"],
        "mae_omzet_teks": rp(raw["mae_omzet"]) if raw["mae_omzet"] is not None else "-",
        "total_prediksi_porsi": total_porsi,
        "total_prediksi_omzet": total_omzet,
        "total_prediksi_omzet_teks": rp(total_omzet),
        "prediksi_harian": preds,
        "estimasi_per_menu": menu_proj,
    }


def _clean_order_qty(qty: float, pack_size: float) -> float | int:
    if abs(pack_size - round(pack_size)) < 1e-6:
        return int(round(qty))
    return round(qty, 2)


def calculate_restock(
    conn: sqlite3.Connection,
    business_date: str,
    safety_pct: float = 15.0,
    days: int = 1,
) -> dict:
    fc = forecast_demand(conn, business_date, days=days)
    if "error" in fc:
        return fc

    shares = _menu_share_14d(conn, business_date)
    total_porsi = float(fc["total_prediksi_porsi"])

    recipe_rows = conn.execute(
        "SELECT menu_id, ingredient_id, qty_per_portion FROM recipes"
    ).fetchall()
    need_map: dict[str, float] = {}
    for r in recipe_rows:
        share = shares.get(r["menu_id"], {}).get("proporsi", 0.0)
        need_map[r["ingredient_id"]] = (
            need_map.get(r["ingredient_id"], 0.0) + total_porsi * share * float(r["qty_per_portion"])
        )

    ing_rows = conn.execute(
        """
        SELECT i.id, i.name, i.unit, i.stock, i.min_stock, i.pack_size, i.unit_price,
               i.supplier_id, s.name AS supplier_name, s.contact AS supplier_contact,
               s.lead_time_days
        FROM ingredients i
        JOIN suppliers s ON s.id = i.supplier_id
        ORDER BY s.id, i.id
        """
    ).fetchall()

    on_order = on_order_quantities(conn)
    all_items: list[dict] = []
    by_supplier: dict[str, dict] = {}
    grand_total = 0

    for ing in ing_rows:
        iid = ing["id"]
        stock = round(float(ing["stock"]), 2)
        min_stock = round(float(ing["min_stock"]), 2)
        pack_size = float(ing["pack_size"])
        unit_price = int(ing["unit_price"])
        need = round(need_map.get(iid, 0.0), 2)
        target = round(need * (1.0 + safety_pct / 100.0) + min_stock, 2)
        incoming = round(on_order.get(iid, 0.0), 2)
        deficit = round(max(0.0, target - stock - incoming), 2)

        if deficit > 0:
            packs = math.ceil(deficit / pack_size)
            order_qty = _clean_order_qty(packs * pack_size, pack_size)
            subtotal = int(round(order_qty * unit_price))
        else:
            packs = 0
            order_qty = 0
            subtotal = 0

        item = {
            "ingredient_id": iid,
            "nama": ing["name"],
            "satuan": ing["unit"],
            "stok_saat_ini": stock,
            "stok_minimum": min_stock,
            "sedang_dipesan": incoming,
            "kebutuhan_prediksi": need,
            "target_stok": target,
            "kekurangan": deficit,
            "ukuran_kemasan": pack_size,
            "jumlah_kemasan": packs,
            "qty_pesan": order_qty,
            "harga_satuan": unit_price,
            "harga_satuan_teks": rp(unit_price),
            "subtotal": subtotal,
            "subtotal_teks": rp(subtotal),
            "supplier_id": ing["supplier_id"],
            "nama_pemasok": ing["supplier_name"],
            "perlu_pesan": order_qty > 0,
        }
        all_items.append(item)

        if order_qty > 0:
            grand_total += subtotal
            sup = by_supplier.setdefault(
                ing["supplier_id"],
                {
                    "supplier_id": ing["supplier_id"],
                    "nama_pemasok": ing["supplier_name"],
                    "kontak": ing["supplier_contact"],
                    "lead_time_days": int(ing["lead_time_days"]),
                    "items": [],
                    "total_estimasi": 0,
                    "total_estimasi_teks": rp(0),
                },
            )
            sup["items"].append({
                "ingredient_id": iid,
                "nama": ing["name"],
                "satuan": ing["unit"],
                "qty": order_qty,
                "pack_size": pack_size,
                "unit_price": unit_price,
                "unit_price_teks": rp(unit_price),
                "subtotal": subtotal,
                "subtotal_teks": rp(subtotal),
                "stok_saat_ini": stock,
                "kebutuhan_prediksi": need,
            })
            sup["total_estimasi"] += subtotal

    suppliers_list = list(by_supplier.values())
    for sup in suppliers_list:
        sup["total_estimasi_teks"] = rp(sup["total_estimasi"])

    return {
        "tanggal_acuan": business_date,
        "horizon_hari": days,
        "safety_pct": safety_pct,
        "metode_prediksi": fc["metode"],
        "prediksi_total_porsi": fc["total_prediksi_porsi"],
        "jumlah_bahan_perlu_pesan": sum(1 for x in all_items if x["perlu_pesan"]),
        "jumlah_pemasok": len(suppliers_list),
        "total_belanja": grand_total,
        "total_belanja_teks": rp(grand_total),
        "per_pemasok": suppliers_list,
        "semua_bahan": all_items,
    }
