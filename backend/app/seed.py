"""Seeder data sintetis 100% fiktif untuk Warung Ayam Bawang Mbak Rara (fiktif).

Semua nama warung, pemasok, transaksi, dan stok dibangkitkan deterministik (seed 2026)
agar demo reproducible dan tidak menggunakan data asli mitra mana pun.

Jalankan: python -m app.seed --reset
"""
from __future__ import annotations

import argparse
import random
from datetime import date, timedelta
from pathlib import Path

from . import db
from .config import Settings, get_settings, today_wib

MENUS: list[dict] = [
    {"id": "M01", "name": "Nasi Ayam Bawang", "price": 18000, "category": "makanan"},
    {"id": "M02", "name": "Nasi Ayam Geprek", "price": 19000, "category": "makanan"},
    {"id": "M03", "name": "Nasi Ayam Kremes", "price": 20000, "category": "makanan"},
    {"id": "M04", "name": "Paket Hemat Ayam + Es Teh", "price": 21000, "category": "paket"},
    {"id": "M05", "name": "Es Teh Manis", "price": 5000, "category": "minuman"},
    {"id": "M06", "name": "Tempe Mendoan (3 pcs)", "price": 8000, "category": "pendamping"},
]

SUPPLIERS: list[dict] = [
    {"id": "S01", "name": "CV Unggas Segar Nusantara (fiktif)", "contact": "0811-0000-0101 (fiktif)", "lead_time_days": 1},
    {"id": "S02", "name": "UD Sembako Makmur Jaya (fiktif)", "contact": "0811-0000-0202 (fiktif)", "lead_time_days": 1},
    {"id": "S03", "name": "Tani Bumbu & Kemasan Lestari (fiktif)", "contact": "0811-0000-0303 (fiktif)", "lead_time_days": 1},
]

INGREDIENTS: list[dict] = [
    {"id": "I01", "name": "Ayam potong", "unit": "potong", "min_stock": 20.0, "pack_size": 10.0, "unit_price": 8500, "supplier_id": "S01"},
    {"id": "I02", "name": "Beras pulen", "unit": "kg", "min_stock": 8.0, "pack_size": 5.0, "unit_price": 14500, "supplier_id": "S02"},
    {"id": "I03", "name": "Minyak goreng", "unit": "liter", "min_stock": 3.0, "pack_size": 2.0, "unit_price": 17500, "supplier_id": "S02"},
    {"id": "I04", "name": "Bawang putih & bumbu", "unit": "kg", "min_stock": 2.0, "pack_size": 1.0, "unit_price": 38000, "supplier_id": "S03"},
    {"id": "I05", "name": "Cabai rawit", "unit": "kg", "min_stock": 1.0, "pack_size": 0.5, "unit_price": 48000, "supplier_id": "S03"},
    {"id": "I06", "name": "Kotak makan & gelas", "unit": "pcs", "min_stock": 80.0, "pack_size": 50.0, "unit_price": 950, "supplier_id": "S03"},
    {"id": "I07", "name": "Tempe papan", "unit": "porsi", "min_stock": 20.0, "pack_size": 10.0, "unit_price": 3200, "supplier_id": "S02"},
]

RECIPES: dict[str, dict[str, float]] = {
    "M01": {"I01": 1.0, "I02": 0.14, "I03": 0.03, "I04": 0.02, "I06": 1.0},
    "M02": {"I01": 1.0, "I02": 0.14, "I03": 0.03, "I04": 0.015, "I05": 0.03, "I06": 1.0},
    "M03": {"I01": 1.0, "I02": 0.14, "I03": 0.04, "I04": 0.02, "I06": 1.0},
    "M04": {"I01": 1.0, "I02": 0.14, "I03": 0.03, "I04": 0.015, "I06": 2.0},
    "M05": {"I06": 1.0},
    "M06": {"I03": 0.02, "I06": 1.0, "I07": 1.0},
}

# Kamus menu yang kompatibel dengan forecasting.predict_days
FORECAST_MENU: dict[str, dict] = {
    m["name"]: {
        "harga_normal": m["price"],
        "takaran_ayam": RECIPES.get(m["id"], {}).get("I01", 0.0),
    }
    for m in MENUS
}

CLOSING_TARGETS: dict[str, float] = {
    "I01": 14.0,
    "I02": 6.0,
    "I03": 1.2,
    "I04": 4.0,
    "I05": 0.1,
    "I06": 60.0,
    "I07": 30.0,
}

_MENU_WEIGHTS = [0.35, 0.15, 0.15, 0.15, 0.12, 0.08]
_QTY_CHOICES = [1, 2, 3]
_QTY_WEIGHTS = [0.70, 0.22, 0.08]
_PAY_CHOICES = ["tunai", "qris", "ojol"]
_PAY_WEIGHTS = [0.50, 0.30, 0.20]
_INT_UNITS = {"potong", "porsi", "pcs"}


def effective_business_date(settings: Settings) -> str:
    """Tanggal bisnis efektif: BUSINESS_DATE dari env bila diset, kalau tidak hari ini WIB."""
    if settings.business_date:
        return settings.business_date
    return today_wib()


def _daily_target(d: date, day_index: int, rng: random.Random) -> int:
    wd = d.weekday()
    if wd <= 3:
        base = 60.0
    elif wd == 4:
        base = 70.0
    else:
        base = 85.0
    target = base * (1.0 + 0.10 * day_index / 59.0) + rng.gauss(0.0, 6.0)
    return max(30, round(target))


def _round_qty(val: float, unit: str) -> float:
    if unit in _INT_UNITS:
        return float(round(val))
    return round(val, 2)


def seed(path: Path | str, business_date: str) -> dict:
    """Reset seluruh tabel dan isi ulang data sintetis 60 hari hingga `business_date`."""
    db.init_schema(path)
    bdate = date.fromisoformat(business_date)
    rng = random.Random(2026)
    menu_by_id = {m["id"]: m for m in MENUS}

    tx_rows: list[dict] = []
    for i in range(60):
        d = bdate - timedelta(days=59 - i)
        d_iso = d.isoformat()
        d_compact = d.strftime("%Y%m%d")
        target_portions = _daily_target(d, i, rng)

        day_items: list[dict] = []
        portions = 0
        while portions < target_portions:
            m = rng.choices(MENUS, weights=_MENU_WEIGHTS, k=1)[0]
            qty = rng.choices(_QTY_CHOICES, weights=_QTY_WEIGHTS, k=1)[0]
            pay = rng.choices(_PAY_CHOICES, weights=_PAY_WEIGHTS, k=1)[0]
            channel = "online" if pay == "ojol" else "kios"
            amount: int | None = m["price"] * qty
            if d < bdate and pay in ("qris", "ojol") and rng.random() < 0.05:
                amount = None
            hour = rng.randint(10, 20)
            minute = rng.randint(0, 59)
            day_items.append({
                "date": d_iso,
                "time": f"{hour:02d}:{minute:02d}",
                "menu_id": m["id"],
                "product": m["name"],
                "qty": qty,
                "amount": amount,
                "payment_method": pay,
                "channel": channel,
                "note": None,
            })
            portions += qty

        day_items.sort(key=lambda r: r["time"])

        # Anomali terencana pada hari bisnis terakhir (untuk demo agen)
        if d == bdate:
            # (a) 3 transaksi QRIS nominal kosong
            qris_rows = [r for r in day_items if r["payment_method"] == "qris"]
            for r in qris_rows[:3]:
                r["amount"] = None

            # (b) 1 duplikasi transaksi tunai (jam, menu, qty, nominal, metode sama)
            tunai_rows = [r for r in day_items if r["payment_method"] == "tunai" and r["amount"]]
            if tunai_rows:
                dup = dict(tunai_rows[len(tunai_rows) // 2])
                day_items.append(dup)

            # (c) selisih harga M03 (qty 2, tercatat Rp20.000 padahal seharusnya Rp40.000)
            day_items.append({
                "date": d_iso,
                "time": "14:25",
                "menu_id": "M03",
                "product": menu_by_id["M03"]["name"],
                "qty": 2,
                "amount": 20000,
                "payment_method": "tunai",
                "channel": "kios",
                "note": None,
            })

            # (d) pesanan besar wajar M01 qty 15 (pesanan kantor)
            day_items.append({
                "date": d_iso,
                "time": "12:10",
                "menu_id": "M01",
                "product": menu_by_id["M01"]["name"],
                "qty": 15,
                "amount": 270000,
                "payment_method": "qris",
                "channel": "kios",
                "note": "pesanan kantor",
            })

            day_items.sort(key=lambda r: r["time"])

        for idx, r in enumerate(day_items, start=1):
            r["id"] = f"TRX-{d_compact}-{idx:03d}"
            tx_rows.append(r)

    # Hitung expected usage untuk business_date guna menyusun stock_counts
    expected_usage: dict[str, float] = {ing["id"]: 0.0 for ing in INGREDIENTS}
    for r in tx_rows:
        if r["date"] != business_date:
            continue
        for ing_id, per_portion in RECIPES.get(r["menu_id"], {}).items():
            expected_usage[ing_id] += r["qty"] * per_portion

    now = db.now_iso()
    stock_rows: list[tuple] = []
    for ing in INGREDIENTS:
        iid = ing["id"]
        closing = CLOSING_TARGETS[iid]
        factor = 1.08 if iid == "I01" else (1.0 + rng.uniform(0.0, 0.015))
        actual_used = expected_usage[iid] * factor
        opening = _round_qty(closing + actual_used, ing["unit"])
        stock_rows.append((business_date, iid, opening, closing, now))

    with db.session(path) as conn:
        # Bersihkan tabel operasional & master secara urut FK
        for tbl in (
            "supplier_inbox",
            "webhook_events",
            "daily_closings",
            "purchase_orders",
            "approvals",
            "agent_steps",
            "agent_runs",
            "stock_counts",
            "transactions",
            "recipes",
            "ingredients",
            "suppliers",
            "menu",
        ):
            conn.execute(f"DELETE FROM {tbl}")

        conn.executemany(
            "INSERT INTO menu (id, name, price, category, active) VALUES (?, ?, ?, ?, 1)",
            [(m["id"], m["name"], m["price"], m["category"]) for m in MENUS],
        )
        conn.executemany(
            "INSERT INTO suppliers (id, name, contact, lead_time_days, webhook_url) VALUES (?, ?, ?, ?, '')",
            [(s["id"], s["name"], s["contact"], s["lead_time_days"]) for s in SUPPLIERS],
        )
        conn.executemany(
            "INSERT INTO ingredients (id, name, unit, stock, min_stock, pack_size, unit_price, supplier_id) "
            "VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
            [
                (
                    ing["id"],
                    ing["name"],
                    ing["unit"],
                    CLOSING_TARGETS[ing["id"]],
                    ing["min_stock"],
                    ing["pack_size"],
                    ing["unit_price"],
                    ing["supplier_id"],
                )
                for ing in INGREDIENTS
            ],
        )
        recipe_rows = [
            (mid, iid, qty)
            for mid, mapping in RECIPES.items()
            for iid, qty in mapping.items()
        ]
        conn.executemany(
            "INSERT INTO recipes (menu_id, ingredient_id, qty_per_portion) VALUES (?, ?, ?)",
            recipe_rows,
        )
        conn.executemany(
            "INSERT INTO transactions (id, date, time, menu_id, product, qty, amount, payment_method, channel, note) "
            "VALUES (:id, :date, :time, :menu_id, :product, :qty, :amount, :payment_method, :channel, :note)",
            tx_rows,
        )
        conn.executemany(
            "INSERT INTO stock_counts (date, ingredient_id, opening, closing, updated_at) "
            "VALUES (?, ?, ?, ?, ?)",
            stock_rows,
        )
        db.set_meta(conn, "business_date", business_date)
        db.set_meta(conn, "seeded_at", now)

    return {
        "business_date": business_date,
        "transactions_count": len(tx_rows),
        "days": 60,
        "ingredients_count": len(INGREDIENTS),
        "suppliers_count": len(SUPPLIERS),
    }


def ensure_seeded(settings: Settings) -> str:
    """Pastikan basis data sudah terisi. Reseed otomatis jika kosong atau tanggal berganti."""
    db.init_schema(settings.database_path)
    target_date = effective_business_date(settings)
    with db.session(settings.database_path) as conn:
        current = db.get_meta(conn, "business_date", "")
        tx_count = conn.execute("SELECT COUNT(*) FROM transactions").fetchone()[0]
    if tx_count == 0 or (settings.auto_reseed_daily and current != target_date):
        seed(settings.database_path, target_date)
        return target_date
    return current or target_date


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Isi atau reset basis data dummy SiapStok.")
    ap.add_argument("--reset", action="store_true", help="Reset seluruh data operasional & isi ulang.")
    ap.add_argument("--date", type=str, default="", help="Tanggal bisnis ISO (YYYY-MM-DD).")
    args = ap.parse_args(argv)
    settings = get_settings()
    target = args.date.strip() or effective_business_date(settings)
    if args.reset:
        res = seed(settings.database_path, target)
    else:
        bdate = ensure_seeded(settings)
        res = {"business_date": bdate, "status": "ok"}
    print(f"SiapStok seed selesai: {res}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
