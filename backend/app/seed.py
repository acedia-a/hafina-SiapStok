"""Seeder data dummy/sintetis untuk Hafina (oleh-oleh & kuliner tradisional Melayu Riau).

Semua nama toko, pemasok, transaksi, dan stok dibangkitkan deterministik (seed 2026)
agar demo reproducible dan tidak menggunakan data asli mitra mana pun.

Jalankan: python -m app.seed --reset
"""
from __future__ import annotations

import argparse
import random
import secrets
from datetime import date, timedelta
from pathlib import Path

from . import db
from .config import Settings, get_settings, today_wib

MENUS: list[dict] = [
    {"id": "M01", "name": "Bolu Kemojo", "price": 25000, "category": "kue_oleh_oleh"},
    {"id": "M02", "name": "Pisang Kipas", "price": 25000, "category": "gorengan"},
    {"id": "M03", "name": "Ketan Talam", "price": 45000, "category": "kue_oleh_oleh"},
    {"id": "M04", "name": "Lopek Bugi", "price": 12000, "category": "kue_oleh_oleh"},
    {"id": "M05", "name": "Es Laksamana Mengamuk", "price": 18000, "category": "minuman"},
    {"id": "M06", "name": "Es Tebak", "price": 15000, "category": "minuman"},
    {"id": "M07", "name": "Kopi Liberika Riau", "price": 16000, "category": "minuman"},
    {"id": "M08", "name": "Es Lancang Kuning", "price": 18000, "category": "minuman"},
    {"id": "M09", "name": "Roti Jala Kari Ayam", "price": 20000, "category": "makanan_ringan"},
    {"id": "M10", "name": "Sagu Lempeng", "price": 15000, "category": "kue_oleh_oleh"},
    {"id": "M11", "name": "Roti Jala Kinca Durian", "price": 20000, "category": "makanan_ringan"},
]

SUPPLIERS: list[dict] = [
    {"id": "S01", "name": "UD Sembako & Tepung Riau Jaya", "contact": "0811-0000-0101", "lead_time_days": 1},
    {"id": "S02", "name": "CV Segar Buah, Unggas & Hasil Bumi Melayu", "contact": "0811-0000-0202", "lead_time_days": 1},
    {"id": "S03", "name": "Toko Kemasan & Pelengkap Minuman Pekanbaru", "contact": "0811-0000-0303", "lead_time_days": 1},
]

INGREDIENTS: list[dict] = [
    {"id": "I01", "name": "Tepung terigu protein sedang", "unit": "kg", "min_stock": 6.0, "pack_size": 5.0, "unit_price": 13500, "supplier_id": "S01"},
    {"id": "I02", "name": "Tepung beras & ketan putih", "unit": "kg", "min_stock": 5.0, "pack_size": 2.0, "unit_price": 16500, "supplier_id": "S01"},
    {"id": "I03", "name": "Tepung sagu asli Riau (Meranti)", "unit": "kg", "min_stock": 4.0, "pack_size": 2.0, "unit_price": 18000, "supplier_id": "S01"},
    {"id": "I04", "name": "Beras ketan putih", "unit": "kg", "min_stock": 4.0, "pack_size": 2.0, "unit_price": 19000, "supplier_id": "S01"},
    {"id": "I05", "name": "Gula pasir, garam & vanili", "unit": "kg", "min_stock": 6.0, "pack_size": 2.0, "unit_price": 17500, "supplier_id": "S01"},
    {"id": "I06", "name": "Gula aren / gula merah", "unit": "kg", "min_stock": 3.0, "pack_size": 1.0, "unit_price": 26000, "supplier_id": "S01"},
    {"id": "I07", "name": "Santan kental (kemasan 1L)", "unit": "liter", "min_stock": 6.0, "pack_size": 2.0, "unit_price": 24000, "supplier_id": "S01"},
    {"id": "I08", "name": "Minyak goreng & margarin", "unit": "liter", "min_stock": 5.0, "pack_size": 2.0, "unit_price": 18500, "supplier_id": "S01"},
    {"id": "I09", "name": "Kopi Liberika asli Riau", "unit": "gram", "min_stock": 1500.0, "pack_size": 500.0, "unit_price": 125, "supplier_id": "S01"},
    {"id": "I10", "name": "Sirup (cocopandan/jeruk) & SKM", "unit": "liter", "min_stock": 4.0, "pack_size": 1.0, "unit_price": 28000, "supplier_id": "S01"},
    {"id": "I11", "name": "Telur ayam", "unit": "butir", "min_stock": 45.0, "pack_size": 30.0, "unit_price": 2200, "supplier_id": "S02"},
    {"id": "I12", "name": "Pisang kepok matang", "unit": "sisir", "min_stock": 6.0, "pack_size": 2.0, "unit_price": 22000, "supplier_id": "S02"},
    {"id": "I13", "name": "Daging durian frozen khas Riau", "unit": "kg", "min_stock": 3.0, "pack_size": 1.0, "unit_price": 85000, "supplier_id": "S02"},
    {"id": "I14", "name": "Mangga kweni matang", "unit": "kg", "min_stock": 5.0, "pack_size": 2.0, "unit_price": 24000, "supplier_id": "S02"},
    {"id": "I15", "name": "Kelapa parut, daun pandan/suji & daun pisang", "unit": "kg", "min_stock": 4.0, "pack_size": 2.0, "unit_price": 16000, "supplier_id": "S02"},
    {"id": "I16", "name": "Ayam & bumbu kari Melayu", "unit": "kg", "min_stock": 2.5, "pack_size": 1.0, "unit_price": 52000, "supplier_id": "S02"},
    {"id": "I17", "name": "Pelengkap es (tape ketan, kolang-kaling, nata de coco, selasih & es)", "unit": "kg", "min_stock": 5.0, "pack_size": 2.0, "unit_price": 20000, "supplier_id": "S03"},
    {"id": "I18", "name": "Kemasan (boks kue, cup sealer & pouch oleh-oleh)", "unit": "pcs", "min_stock": 90.0, "pack_size": 50.0, "unit_price": 1400, "supplier_id": "S03"},
]

RECIPES: dict[str, dict[str, float]] = {
    "M01": {"I01": 0.15, "I05": 0.10, "I07": 0.15, "I08": 0.05, "I11": 2.0, "I15": 0.03, "I18": 1.0},
    "M02": {"I01": 0.08, "I02": 0.04, "I05": 0.03, "I08": 0.10, "I12": 0.35, "I18": 1.0},
    "M03": {"I01": 0.06, "I02": 0.04, "I04": 0.25, "I05": 0.10, "I07": 0.20, "I11": 2.0, "I13": 0.10, "I18": 1.0},
    "M04": {"I02": 0.10, "I05": 0.02, "I06": 0.04, "I07": 0.06, "I15": 0.10, "I18": 1.0},
    "M05": {"I05": 0.04, "I07": 0.08, "I14": 0.15, "I15": 0.01, "I17": 0.12, "I18": 1.0},
    "M06": {"I02": 0.04, "I03": 0.03, "I07": 0.05, "I10": 0.06, "I17": 0.15, "I18": 1.0},
    "M07": {"I05": 0.02, "I06": 0.02, "I09": 25.0, "I10": 0.04, "I17": 0.08, "I18": 1.0},
    "M08": {"I07": 0.05, "I10": 0.07, "I14": 0.12, "I17": 0.15, "I18": 1.0},
    "M09": {"I01": 0.08, "I05": 0.01, "I07": 0.08, "I08": 0.02, "I11": 0.5, "I16": 0.12, "I18": 1.0},
    "M10": {"I03": 0.18, "I05": 0.02, "I06": 0.03, "I15": 0.12, "I18": 1.0},
    "M11": {"I01": 0.08, "I05": 0.02, "I06": 0.03, "I07": 0.08, "I08": 0.02, "I11": 0.5, "I13": 0.06, "I15": 0.01, "I18": 1.0},
}

FORECAST_MENU: dict[str, dict] = {
    m["name"]: {
        "harga_normal": m["price"],
        "takaran_ayam": RECIPES.get(m["id"], {}).get("I01", 0.0),
    }
    for m in MENUS
}

CLOSING_TARGETS: dict[str, float] = {
    "I01": 4.0,
    "I02": 3.5,
    "I03": 5.5,
    "I04": 5.0,
    "I05": 4.5,
    "I06": 4.2,
    "I07": 4.0,
    "I08": 3.0,
    "I09": 1800.0,
    "I10": 5.2,
    "I11": 30.0,
    "I12": 4.0,
    "I13": 2.0,
    "I14": 3.5,
    "I15": 5.5,
    "I16": 3.5,
    "I17": 3.5,
    "I18": 65.0,
}

_MENU_WEIGHTS = [0.15, 0.13, 0.10, 0.09, 0.10, 0.09, 0.09, 0.07, 0.06, 0.06, 0.06]
_QTY_CHOICES = [1, 2, 3]
_QTY_WEIGHTS = [0.70, 0.22, 0.08]
_PAY_CHOICES = ["tunai", "qris", "transfer"]
_PAY_WEIGHTS = [0.50, 0.30, 0.20]
_INT_UNITS = {"potong", "porsi", "pcs", "butir", "gram"}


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


def _simulate_cash_payment(amount: int, cash_rng: random.Random) -> tuple[int, int]:
    """Simulasikan pembayaran tunai dengan campuran uang pas (~30%) dan uang lebih berpecahan Rupiah (~70%)."""
    if amount <= 0:
        return 0, 0
    candidates: set[int] = set()
    for step in (5_000, 10_000, 20_000, 50_000, 100_000):
        rounded = ((amount + step - 1) // step) * step
        if rounded > amount and rounded - amount <= 85_000:
            candidates.add(rounded)
        elif rounded == amount and step in (50_000, 100_000):
            candidates.add(amount + 50_000)
    over = sorted(c for c in candidates if c > amount)
    if over and cash_rng.random() < 0.70:
        chosen = cash_rng.choice(over[:4])
        return chosen, chosen - amount
    return amount, 0


def seed(path: Path | str, business_date: str) -> dict:
    """Reset seluruh tabel dan isi ulang data sintetis 60 hari hingga `business_date`."""
    db.init_schema(path)
    bdate = date.fromisoformat(business_date)
    rng = random.Random(2026)
    cash_rng = random.Random(202605)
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
            channel = "online" if pay == "transfer" else "kios"
            amount: int | None = m["price"] * qty
            if d < bdate and pay in ("qris", "transfer") and rng.random() < 0.05:
                amount = None
            if pay == "tunai" and amount is not None:
                cash_received, change_amount = _simulate_cash_payment(amount, cash_rng)
            else:
                cash_received, change_amount = None, None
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
                "cash_received": cash_received,
                "change_amount": change_amount,
            })
            portions += qty

        day_items.sort(key=lambda r: r["time"])

        if d == bdate:
            qris_rows = [r for r in day_items if r["payment_method"] == "qris"]
            for r in qris_rows[:3]:
                r["amount"] = None

            tunai_rows = [r for r in day_items if r["payment_method"] == "tunai" and r["amount"]]
            if tunai_rows:
                dup = dict(tunai_rows[len(tunai_rows) // 2])
                day_items.append(dup)

            mismatch_cash, mismatch_change = _simulate_cash_payment(45000, cash_rng)
            day_items.append({
                "date": d_iso,
                "time": "14:25",
                "menu_id": "M03",
                "product": menu_by_id["M03"]["name"],
                "qty": 2,
                "amount": 45000,
                "payment_method": "tunai",
                "channel": "kios",
                "note": None,
                "cash_received": mismatch_cash,
                "change_amount": mismatch_change,
            })

            day_items.append({
                "date": d_iso,
                "time": "12:10",
                "menu_id": "M01",
                "product": menu_by_id["M01"]["name"],
                "qty": 15,
                "amount": 15 * menu_by_id["M01"]["price"],
                "payment_method": "qris",
                "channel": "kios",
                "note": "pesanan oleh-oleh rombongan kantor",
                "cash_received": None,
                "change_amount": None,
            })

            day_items.sort(key=lambda r: r["time"])

        for idx, r in enumerate(day_items, start=1):
            r["id"] = f"TRX-{d_compact}-{idx:03d}"
            tx_rows.append(r)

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
        factor = 1.08 if iid == "I01" else (1.0 + rng.uniform(0.0, 0.012))
        actual_used = expected_usage[iid] * factor
        opening = _round_qty(closing + actual_used, ing["unit"])
        stock_rows.append((business_date, iid, opening, closing, now))

    with db.session(path) as conn:
        for tbl in (
            "supplier_inbox",
            "webhook_events",
            "daily_closings",
            "purchase_orders",
            "approvals",
            "agent_steps",
            "agent_runs",
            "stock_counts",
            "production_logs",
            "transactions",
            "recipes",
            "ingredient_losses",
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
            "INSERT INTO transactions (id, date, time, menu_id, product, qty, amount, payment_method, channel, note, cash_received, change_amount) "
            "VALUES (:id, :date, :time, :menu_id, :product, :qty, :amount, :payment_method, :channel, :note, :cash_received, :change_amount)",
            tx_rows,
        )
        conn.executemany(
            "INSERT INTO stock_counts (date, ingredient_id, opening, closing, updated_at) "
            "VALUES (?, ?, ?, ?, ?)",
            stock_rows,
        )
        db.set_meta(conn, "business_date", business_date)
        db.set_meta(conn, "seeded_at", now)
        db.set_meta(conn, "dataset_id", secrets.token_hex(6))

    return {
        "business_date": business_date,
        "transactions_count": len(tx_rows),
        "days": 60,
        "ingredients_count": len(INGREDIENTS),
        "suppliers_count": len(SUPPLIERS),
    }


def ensure_seeded(settings: Settings) -> str:
    """Isi data awal bila kosong, lalu samakan tanggal bisnisnya.

    Data simulasi hanya dibuat ulang saat mode demo berganti tanggal (atau AUTO_RESEED_DAILY aktif).
    Pada mode biasa, pergantian hari tidak pernah menghapus transaksi, PO, maupun riwayat agen.
    """
    db.init_schema(settings.database_path)
    target_date = effective_business_date(settings)
    with db.session(settings.database_path) as conn:
        current = db.get_meta(conn, "business_date", "")
        tx_count = conn.execute("SELECT COUNT(*) FROM transactions").fetchone()[0]
    reseed_on_change = settings.demo_mode or settings.auto_reseed_daily
    if tx_count == 0 or (reseed_on_change and current != target_date) or (not settings.demo_mode and current > target_date):
        seed(settings.database_path, target_date)
        return target_date
    return current_business_date(settings)


def current_business_date(settings: Settings) -> str:
    """Tanggal bisnis aktif. Pada mode biasa maju sendiri saat hari berganti tanpa menghapus data."""
    target = effective_business_date(settings)
    with db.session(settings.database_path) as conn:
        current = db.get_meta(conn, "business_date", "")
        if settings.demo_mode or (current and current >= target):
            return current or target
        conn.execute(
            "INSERT OR IGNORE INTO stock_counts (date, ingredient_id, opening, closing, updated_at) "
            "SELECT ?, id, stock, stock, ? FROM ingredients",
            (target, db.now_iso()),
        )
        db.set_meta(conn, "business_date", target)
    return target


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
