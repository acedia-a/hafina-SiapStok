"""Pengujian unit untuk seeder sintetis dan seluruh modul analitik domain."""
from __future__ import annotations

from app import db, seed
from app.domain import anomalies, inventory, reconciliation, restock, sales


def test_seed_and_sales_summary(tmp_settings):
    info = seed.seed(tmp_settings.database_path, "2026-06-15")
    assert info["days"] == 60
    assert info["transactions_count"] > 1500

    with db.session(tmp_settings.database_path) as conn:
        s = sales.get_sales_summary(conn, "2026-06-15")

    assert s["tanggal"] == "2026-06-15"
    assert s["jumlah_transaksi"] >= 30
    assert s["total_porsi"] >= 50
    assert s["omzet_estimasi"] > s["omzet_tercatat"] > 0
    assert s["transaksi_nominal_kosong"] >= 3
    assert len(s["top_menu"]) == 3
    assert s["perbandingan_7_hari"]["hari_pembanding"] == 7


def test_planted_anomalies_all_detected(tmp_settings):
    seed.seed(tmp_settings.database_path, "2026-06-15")
    with db.session(tmp_settings.database_path) as conn:
        res = anomalies.detect_anomalies(conn, "2026-06-15")

    kinds = res["ringkasan_jenis"]
    assert kinds.get("missing_amount", 0) >= 3
    assert kinds.get("price_mismatch", 0) >= 1
    assert kinds.get("duplicate", 0) >= 1
    assert kinds.get("qty_outlier", 0) >= 1
    assert res["ringkasan_tingkat"]["tinggi"] >= 1
    # Pastikan tidak ada bahasa tuduhan
    for item in res["daftar"]:
        low = item["detail"].lower()
        for bad in ("mencuri", "curang", "korupsi", "maling"):
            assert bad not in low


def test_stock_reconciliation_flags_chicken_only(tmp_settings):
    seed.seed(tmp_settings.database_path, "2026-06-15")
    with db.session(tmp_settings.database_path) as conn:
        res = reconciliation.reconcile_stock(conn, "2026-06-15")
        missing = reconciliation.reconcile_stock(conn, "2026-06-01")

    assert res["ada_hitung_stok"] is True
    assert res["jumlah_bahan"] == 18
    assert res["jumlah_selisih"] == 1
    selisih_ids = [it["ingredient_id"] for it in res["items"] if it["status"] == "selisih"]
    assert selisih_ids == ["I01"]

    # Tanggal tanpa hitung stok harus ditangani rapi
    assert missing["ada_hitung_stok"] is False
    assert missing["jumlah_selisih"] == 0


def test_inventory_forecast_and_restock(tmp_settings):
    seed.seed(tmp_settings.database_path, "2026-06-15")
    with db.session(tmp_settings.database_path) as conn:
        inv = inventory.check_inventory(conn)
        fc = restock.forecast_demand(conn, "2026-06-15", days=1)
        rs = restock.calculate_restock(conn, "2026-06-15", safety_pct=15.0, days=1)

    low_ids = {it["ingredient_id"] for it in inv["items"] if it["status"] == "menipis"}
    assert {"I01", "I02", "I05", "I07", "I08", "I11", "I12", "I13", "I14", "I17", "I18"} <= low_ids
    assert "I03" not in low_ids and "I04" not in low_ids and "I09" not in low_ids and "I15" not in low_ids

    assert fc["metode"] == "regression"
    assert fc["total_prediksi_porsi"] > 0
    assert fc["total_prediksi_omzet"] > 0

    sup_ids = {s["supplier_id"] for s in rs["per_pemasok"]}
    assert sup_ids == {"S01", "S02", "S03"}
    assert rs["total_belanja"] > 0
    for sup in rs["per_pemasok"]:
        assert "fiktif" not in sup["nama_pemasok"].lower()
        assert "fiktif" not in sup["kontak"].lower()
        for it in sup["items"]:
            # Kelipatan pack_size
            ratio = it["qty"] / it["pack_size"]
            assert abs(ratio - round(ratio)) < 1e-6
