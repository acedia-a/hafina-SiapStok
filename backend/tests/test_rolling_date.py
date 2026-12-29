"""Pengujian v6: tanggal bisnis mengikuti hari ini tanpa menghapus data."""
from __future__ import annotations

from dataclasses import replace

import pytest

from app import db, seed


@pytest.fixture
def live(tmp_settings, monkeypatch):
    def set_today(value: str):
        monkeypatch.setattr(seed, "today_wib", lambda: value)
        return replace(tmp_settings, business_date="")

    return set_today


def _count(cfg, day: str) -> int:
    with db.session(cfg.database_path) as conn:
        return conn.execute("SELECT COUNT(*) FROM transactions WHERE date = ?", (day,)).fetchone()[0]


def test_date_rolls_forward_and_keeps_history(live):
    cfg = live("2026-12-30")
    assert seed.ensure_seeded(cfg) == "2026-12-30"
    before = _count(cfg, "2026-12-30")
    with db.session(cfg.database_path) as conn:
        db.set_meta(conn, "penanda", "tetap")

    cfg = live("2027-01-02")
    assert seed.current_business_date(cfg) == "2027-01-02"
    assert _count(cfg, "2026-12-30") == before
    assert all(_count(cfg, d) > 0 for d in ("2026-12-31", "2027-01-01", "2027-01-02"))
    with db.session(cfg.database_path) as conn:
        assert db.get_meta(conn, "penanda", "") == "tetap"
        assert conn.execute("SELECT COUNT(*) FROM stock_counts WHERE date = '2027-01-02'").fetchone()[0] == 18

    # Dipanggil lagi pada hari yang sama tidak menambah transaksi
    total = _count(cfg, "2027-01-02")
    seed.current_business_date(cfg)
    assert _count(cfg, "2027-01-02") == total


def test_locked_date_does_not_move(tmp_settings):
    seed.ensure_seeded(tmp_settings)
    assert seed.current_business_date(tmp_settings) == tmp_settings.business_date
