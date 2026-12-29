"""Setiap test di sini mengunci satu bug yang pernah ditemukan agar tidak muncul lagi."""
from __future__ import annotations

from dataclasses import replace

import httpx
import pytest

from app import db, seed
from app.agent import planner, scope_guard
from app.main import create_app


def _client(app) -> httpx.AsyncClient:
    return httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://t")


def _order(order_id: str, day: str, *items: tuple[str, int, int]) -> dict:
    return {
        "id": order_id, "date": day, "time": "10:00", "paymentMethod": "Tunai", "employee": "Uji",
        "items": [{"name": n, "qty": q, "price": p} for n, q, p in items],
    }


# ---------- Perintah ----------
@pytest.mark.parametrize("command,intent", [
    ("Berapa porsi terjual hari ini?", "sales_only"),
    ("Produk paling populer apa?", "sales_only"),
    ("Halo, berapa omzet hari ini?", "sales_only"),
    ("Bahan apa yang menipis?", "stock_only"),
    ("Prediksi penjualan besok", "forecast_only"),
    ("Prediksi penjualan dan siapkan rencana restock besok", "restock_only"),
    ("Buat PO untuk pemasok", "restock_only"),
    ("Audit anomali transaksi dan rekonsiliasi stok hari ini", "audit_only"),
    ("Bagaimana saran untuk meningkatkan penjualan toko minggu ini?", "umkm_advice"),
    ("Berapa harga pasar tepung terigu?", "market_info"),
    ("Rekomendasi toko pemasok bahan baku", "market_info"),
    ("Siapa toko saingan Bolu Kemojo?", "market_info"),
    ("Oleh2 apa aja yang tersedia di Hafina?", "menu_only"),
    ("Daftar menu yang dijual", "menu_only"),
    ("hai", "greeting"),
    ("Halo apa kabar", "help_capabilities"),
])
def test_intent_uses_whole_words(command, intent):
    assert planner.plan_from_command(command, "2027-01-08")["intent"] == intent


@pytest.mark.asyncio
async def test_sales_question_never_creates_purchase_orders(api_client):
    client, _ = api_client
    run = (await client.post("/api/runs?wait=true", json={"command": "Berapa porsi terjual hari ini?"})).json()
    assert run["approvals"] == [] and "porsi" in run["summary"]


@pytest.mark.parametrize("command,allowed", [
    ("Hitung harga untuk partai besar", True),
    ("Slot pesanan katering minggu ini", True),
    ("Resep turunan bolu kemojo", True),
    ("Halo apa kabar semoga harimu menyenangkan", True),
    ("Partai mana yang menang pemilu", False),
    ("Main slot gacor", False),
    ("Hitung turunan fungsi x kuadrat", False),
])
def test_scope_guard_keeps_business_words(command, allowed):
    assert scope_guard.check_command_scope(command).allowed is allowed


@pytest.mark.parametrize("summary,closed,blocked", [
    ("PO sudah dikirim ke pemasok.", False, True),
    ("Purchase order untuk S01 telah berhasil dikirim.", False, True),
    ("Buku harian sudah resmi ditutup.", False, True),
    ("Tutup buku Desember 2026 sudah dilakukan.", False, True),
    ("Tutup buku Desember 2026 sudah dilakukan.", True, False),
    ("Draf PO sudah disiapkan dan menunggu persetujuan pemilik.", False, False),
])
def test_false_execution_claims(summary, closed, blocked):
    assert bool(scope_guard.check_false_execution_claims(summary, closed)) is blocked


# ---------- Ketahanan server ----------
@pytest.mark.asyncio
async def test_interrupted_run_does_not_block_agent_after_restart(tmp_settings):
    create_app(settings=tmp_settings)
    with db.session(tmp_settings.database_path) as conn:
        conn.execute(
            "INSERT INTO agent_runs (id, command, status, mode, business_date, plan_json, created_at, updated_at) "
            "VALUES ('RUN-x', 'x', 'running', 'rules', '2026-06-15', '[]', '2026-06-15', '2026-06-15')")
    async with _client(create_app(settings=tmp_settings)) as c:
        assert (await c.get("/api/runs/RUN-x")).json()["status"] == "failed"
        assert (await c.post("/api/runs?wait=true", json={"command": "Audit transaksi"})).status_code == 200


@pytest.mark.asyncio
async def test_new_day_keeps_history_outside_demo_mode(tmp_settings, monkeypatch):
    live = replace(tmp_settings, business_date="")
    monkeypatch.setattr(seed, "today_wib", lambda: "2027-01-08")
    async with _client(create_app(settings=live)) as c:
        await c.post("/api/transactions", json=_order("TRX-0001", "2027-01-08", ("Bolu Kemojo", 2, 25000)))
        monkeypatch.setattr(seed, "today_wib", lambda: "2027-01-09")
        assert (await c.get("/api/clock")).json()["business_date"] == "2027-01-09"  # tanpa restart
        inventory = (await c.get("/api/inventory")).json()
        assert inventory["reconciliation"]["ada_hitung_stok"] and inventory["reconciliation"]["jumlah_selisih"] == 0
    async with _client(create_app(settings=live)) as c:  # dan sesudah restart
        rows = (await c.get("/api/transactions?date=2027-01-08&limit=500")).json()["transactions"]
        assert any(r["id"] == "TRX-0001" for r in rows)


@pytest.mark.asyncio
async def test_demo_data_is_stable_across_databases(tmp_settings, tmp_path):
    exports = []
    for name in ("a.db", "b.db"):
        cfg = replace(tmp_settings, business_date="2027-01-08", database_path=tmp_path / name)
        async with _client(create_app(settings=cfg)) as c:
            exports.append((await c.get("/api/transactions/export")).json())
    assert exports[0] == exports[1]


# ---------- Transaksi dan stok ----------
@pytest.mark.asyncio
async def test_cancelled_order_returns_ingredients_and_only_that_order(api_client):
    client, _ = api_client
    before = (await client.get("/api/inventory")).json()
    await client.post("/api/transactions", json=_order(
        "TRX-0001", "2026-06-15", ("Bolu Kemojo", 2, 25000), ("Es Tebak", 1, 15000)))
    await client.post("/api/transactions", json=_order("TRX-00010", "2026-06-15", ("Es Tebak", 1, 15000)))
    orders = {o["id"]: o for o in (await client.get("/api/transactions/export")).json()["orders"]}
    assert len(orders["TRX-0001"]["items"]) == 2 and orders["TRX-0001"]["total"] == 65000

    assert (await client.delete("/api/transactions/TRX-0001")).json()["deleted_rows"] == 2
    assert (await client.delete("/api/transactions/TRX-00010")).json()["deleted_rows"] == 1
    assert (await client.get("/api/inventory")).json()["inventory"] == before["inventory"]


@pytest.mark.asyncio
async def test_approved_order_is_not_reordered_and_receiving_adds_stock_once(api_client):
    client, _ = api_client
    run = (await client.post("/api/runs?wait=true", json={"command": "Siapkan restock besok"})).json()
    for approval in run["approvals"]:
        await client.post(f"/api/approvals/{approval['id']}/approve", json={})
    again = (await client.post("/api/runs?wait=true", json={"command": "Siapkan restock besok"})).json()
    assert again["approvals"] == [] and "Tidak ada bahan yang perlu dipesan" in again["summary"]

    po = (await client.get("/api/purchase-orders")).json()["purchase_orders"][0]
    item = po["items"][0]

    async def stock() -> float:
        items = (await client.get("/api/inventory")).json()["inventory"]["items"]
        return next(i["stok_saat_ini"] for i in items if i["ingredient_id"] == item["ingredient_id"])

    before = await stock()
    assert (await client.post(f"/api/purchase-orders/{po['id']}/receive")).status_code == 200
    assert await stock() == pytest.approx(before + item["qty"])
    assert (await client.post(f"/api/purchase-orders/{po['id']}/receive")).status_code == 409


# ---------- Prediksi dan akses ----------
@pytest.mark.asyncio
async def test_forecast_covers_30_days_with_random_forest(api_client):
    client, _ = api_client
    fc = (await client.get("/api/forecast?days=30")).json()
    assert len(fc["prediksi_harian"]) == 30 and fc["metode"] == "regression"


@pytest.mark.asyncio
async def test_internal_token_and_locked_key(tmp_settings):
    cfg = replace(tmp_settings, internal_api_token="rahasia", llm_config_locked=True)
    async with _client(create_app(settings=cfg)) as c:
        assert (await c.get("/api/health")).status_code == 200
        assert (await c.get("/api/approvals")).status_code == 401
        c.headers["X-Internal-Token"] = "rahasia"
        assert (await c.get("/api/approvals")).status_code == 200
        assert (await c.delete("/api/llm/config")).status_code == 403
        assert (await c.post("/api/llm/config", json={"api_key": "gsk_x"})).status_code == 403


@pytest.mark.asyncio
async def test_cash_received_and_change_seeded_exported_and_ingested(api_client, tmp_settings):
    client, _ = api_client
    with db.session(tmp_settings.database_path) as conn:
        tunai_rows = conn.execute(
            "SELECT amount, cash_received, change_amount FROM transactions WHERE payment_method = 'tunai'"
        ).fetchall()
    assert tunai_rows
    assert all(r["cash_received"] is not None and r["change_amount"] is not None for r in tunai_rows)
    assert all(r["cash_received"] >= r["amount"] for r in tunai_rows if r["amount"] is not None)
    assert all(r["change_amount"] == r["cash_received"] - r["amount"] for r in tunai_rows if r["amount"] is not None)
    assert any(r["change_amount"] > 0 for r in tunai_rows)

    exported = (await client.get("/api/transactions/export")).json()["orders"]
    tunai_orders = [o for o in exported if o["paymentMethod"] == "Tunai"]
    assert tunai_orders
    assert all(isinstance(o["cashReceived"], int) and isinstance(o["change"], int) for o in tunai_orders)
    assert any(o["change"] > 0 for o in tunai_orders)

    multi = _order("TRX-CASH-MULTI", "2026-06-15", ("Bolu Kemojo", 2, 25000), ("Es Tebak", 1, 15000))
    multi["cashReceived"] = 100000
    assert (await client.post("/api/transactions", json=multi)).status_code == 200
    after_export = {o["id"]: o for o in (await client.get("/api/transactions/export")).json()["orders"]}
    saved = after_export["TRX-CASH-MULTI"]
    assert saved["total"] == 65000
    assert saved["cashReceived"] == 100000
    assert saved["change"] == 35000


@pytest.mark.asyncio
async def test_ingredient_restock_and_po_receive_return_menu_capacities(api_client):
    client, _ = api_client
    inv_before = (await client.get("/api/inventory")).json()
    assert "menu_capacities" in inv_before and len(inv_before["menu_capacities"]) >= 10
    bolu_before = next(m for m in inv_before["menu_capacities"] if m["menu_id"] == "M01")["max_portions"]
    diff_before = inv_before["reconciliation"]["jumlah_selisih"]

    # Restok I11 (Telur ayam) yang membatasi Bolu Kemojo (stok awal 30 butir = 15 porsi)
    res = await client.post("/api/ingredients/I11/restock", json={"add_qty": 60})
    assert res.status_code == 200
    body = res.json()
    assert body["added_qty"] == 60
    assert any(m["menu_id"] == "M01" and m["added_portions"] > 0 for m in body["affected_menus"])
    bolu_after = next(m for m in body["menu_capacities"] if m["menu_id"] == "M01")["max_portions"]
    assert bolu_after > bolu_before

    inv_after = (await client.get("/api/inventory")).json()
    assert inv_after["reconciliation"]["jumlah_selisih"] == diff_before

    # Pastikan PO receive juga mengembalikan affected_menus dan menu_capacities
    run = (await client.post("/api/runs?wait=true", json={"command": "Siapkan restock besok"})).json()
    if run["approvals"]:
        apv = run["approvals"][0]
        await client.post(f"/api/approvals/{apv['id']}/approve", json={})
        po = (await client.get("/api/purchase-orders")).json()["purchase_orders"][0]
        recv = (await client.post(f"/api/purchase-orders/{po['id']}/receive")).json()
        assert "menu_capacities" in recv and "affected_menus" in recv


@pytest.mark.asyncio
async def test_production_validates_and_deducts_ingredients_without_double_deduction(api_client):
    client, _ = api_client
    inv_before = (await client.get("/api/inventory")).json()
    diff_before = inv_before["reconciliation"]["jumlah_selisih"]
    stock_of = lambda inv, iid: next(i["stok_saat_ini"] for i in inv["inventory"]["items"] if i["ingredient_id"] == iid)
    eggs_before = stock_of(inv_before, "I11")
    flour_before = stock_of(inv_before, "I01")

    # Menambah melebihi kapasitas bahan baku wajib ditolak 409 dan stok tidak berubah
    too_many = await client.post("/api/production", json={"product_name": "Bolu Kemojo", "qty": 99})
    assert too_many.status_code == 409
    assert stock_of((await client.get("/api/inventory")).json(), "I11") == eggs_before

    # Mengurangi / qty <= 0 wajib ditolak 422 (kue jadi tidak bisa kembali jadi bahan mentah)
    assert (await client.post("/api/production", json={"product_name": "Bolu Kemojo", "qty": -2})).status_code == 422
    assert (await client.post("/api/production", json={"product_name": "Bolu Kemojo", "qty": 0})).status_code == 422

    # Produksi +5 Bolu Kemojo mengurangi 10 butir telur & 0.75 kg tepung
    ok = await client.post("/api/production", json={"product_name": "Bolu Kemojo", "qty": 5})
    assert ok.status_code == 200
    body = ok.json()
    assert body["has_recipe"] is True
    assert stock_of(body, "I11") == pytest.approx(eggs_before - 10)
    assert stock_of(body, "I01") == pytest.approx(flour_before - 0.75)

    # Rekonsiliasi tetap seimbang setelah produksi
    inv_after_prod = (await client.get("/api/inventory")).json()
    assert inv_after_prod["reconciliation"]["jumlah_selisih"] == diff_before

    # Penjualan dari etalase (deductIngredients: False) tidak memotong bahan dua kali
    sale = _order("TRX-ETALASE-1", "2026-06-15", ("Bolu Kemojo", 3, 25000))
    sale["deductIngredients"] = False
    assert (await client.post("/api/transactions", json=sale)).status_code == 200
    inv_after_sale = (await client.get("/api/inventory")).json()
    assert stock_of(inv_after_sale, "I11") == pytest.approx(eggs_before - 10)
    assert inv_after_sale["reconciliation"]["jumlah_selisih"] == diff_before


@pytest.mark.asyncio
async def test_ingredient_loss_deduct_and_create_menu_with_new_ingredient(api_client):
    client, _ = api_client
    inv_before = (await client.get("/api/inventory")).json()
    diff_before = inv_before["reconciliation"]["jumlah_selisih"]
    stock_of = lambda inv, iid: next(i["stok_saat_ini"] for i in inv["inventory"]["items"] if i["ingredient_id"] == iid)
    eggs_before = stock_of(inv_before, "I11")

    # Pengurangan melebihi sisa stok ditolak 409
    assert (await client.post("/api/ingredients/I11/deduct", json={"qty": 9999, "reason": "Jatuh"})).status_code == 409

    # Pengurangan karena kecelakaan kerja mengurangi stok tanpa menimbulkan selisih rekonsiliasi
    ded = await client.post("/api/ingredients/I11/deduct", json={"qty": 4, "reason": "Telur jatuh saat diangkut"})
    assert ded.status_code == 200
    assert stock_of(ded.json(), "I11") == pytest.approx(eggs_before - 4)
    assert (await client.get("/api/inventory")).json()["reconciliation"]["jumlah_selisih"] == diff_before

    # Buat produk baru dengan campuran bahan lama (I01) dan bahan baru ("Keju Cheddar")
    too_high = await client.post("/api/menus", json={
        "name": "Kue Keju Baru",
        "price": 30000,
        "category": "Makanan",
        "initial_stock": 10,
        "recipe": [
            {"ingredient_id": "I01", "qty_per_portion": 0.1},
            {"name": "Keju Cheddar", "qty_per_portion": 0.5, "unit": "kg", "initial_stock": 2.0, "min_stock": 1.0, "pack_size": 1.0, "unit_price": 45000},
        ],
    })
    assert too_high.status_code == 409  # butuh 5 kg keju padahal stok awal hanya 2 kg

    created = await client.post("/api/menus", json={
        "name": "Kue Keju Baru",
        "price": 30000,
        "category": "Makanan",
        "initial_stock": 2,
        "recipe": [
            {"ingredient_id": "I01", "qty_per_portion": 0.1},
            {"name": "Keju Cheddar", "qty_per_portion": 0.5, "unit": "kg", "initial_stock": 5.0, "min_stock": 1.0, "pack_size": 1.0, "unit_price": 45000},
        ],
    })
    assert created.status_code == 200
    body = created.json()
    assert len(body["created_ingredients"]) == 1
    assert body["created_ingredients"][0]["nama"] == "Keju Cheddar"
    new_ing_id = body["created_ingredients"][0]["ingredient_id"]
    # Stok awal 5 kg - (2 * 0.5 kg) = 4 kg
    assert stock_of(body, new_ing_id) == pytest.approx(4.0)
    assert any(m["nama"] == "Kue Keju Baru" for m in body["menu_capacities"])


@pytest.mark.asyncio
async def test_agent_knows_available_souvenirs_and_new_products(api_client):
    client, _ = api_client
    run = (await client.post("/api/runs?wait=true", json={"command": "oleh2 apa aja yang tersedia di hafina"})).json()
    summary = run["summary"]
    assert "Bolu Kemojo" in summary and "Pisang Kipas" in summary and "Ketan Talam" in summary

    # Setelah produk baru ditambahkan ke DB, agen juga langsung mengenalnya
    await client.post("/api/menus", json={
        "name": "Bolu Pandan Lapis",
        "price": 32000,
        "category": "kue_oleh_oleh",
        "initial_stock": 0,
        "recipe": [{"ingredient_id": "I01", "qty_per_portion": 0.1}],
    })
    run2 = (await client.post("/api/runs?wait=true", json={"command": "daftar menu oleh-oleh hafina sekarang"})).json()
    assert "Bolu Pandan Lapis" in run2["summary"]


@pytest.mark.asyncio
async def test_promo_discounted_order_amount_and_note_persisted(api_client):
    client, _ = api_client
    payload = {
        "id": "TRX-PROMO-1",
        "date": "2026-06-15",
        "time": "11:00",
        "paymentMethod": "Tunai",
        "cashReceived": 50000,
        "employee": "Kasir Uji",
        "promoNote": "Paket Oleh-oleh Santai",
        "deductIngredients": False,
        "items": [
            {"name": "Bolu Kemojo", "qty": 1, "price": 25000, "amount": 20000},
            {"name": "Es Tebak", "qty": 1, "price": 15000, "amount": 12000},
        ],
    }
    assert (await client.post("/api/transactions", json=payload)).status_code == 200
    exported = {o["id"]: o for o in (await client.get("/api/transactions/export")).json()["orders"]}
    saved = exported["TRX-PROMO-1"]
    assert saved["total"] == 32000
    assert saved["cashReceived"] == 50000
    assert saved["change"] == 18000
    rows = (await client.get("/api/transactions?date=2026-06-15&limit=500")).json()["transactions"]
    assert any("Promo: Paket Oleh-oleh Santai" in (r["note"] or "") for r in rows if r["id"].startswith("TRX-PROMO-1"))
