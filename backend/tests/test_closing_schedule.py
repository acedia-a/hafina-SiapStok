"""Pengujian v5: tutup buku bulanan hanya dibuka tanggal 25 sampai akhir bulan."""
from __future__ import annotations

from dataclasses import replace

import httpx
import pytest

from app import db
from app.domain.closing import current_period
from app.main import create_app


@pytest.mark.parametrize("today", ["2026-12-01", "2026-12-24", "2027-02-10"])
def test_closed_before_day_25(today):
    with pytest.raises(ValueError, match="akhir bulan"):
        current_period(today)


@pytest.mark.parametrize("today,start", [
    ("2026-12-25", "2026-12-01"), ("2026-12-31", "2026-12-01"), ("2027-02-28", "2027-02-01"),
])
def test_open_from_day_25(today, start):
    assert tuple(d.isoformat() for d in current_period(today)) == (start, today)


async def _ask(cfg, *commands):
    app = create_app(settings=cfg)
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://t") as c:
        runs = [(await c.post("/api/runs?wait=true", json={"command": cmd})).json() for cmd in commands]
    return runs


@pytest.mark.asyncio
async def test_mid_month_request_is_refused(tmp_settings):
    [run] = await _ask(replace(tmp_settings, business_date="2026-12-15"), "Lakukan tutup buku bulanan")
    assert run["approvals"] == []
    assert "25 s.d. 31" in run["summary"]


@pytest.mark.asyncio
async def test_month_end_totals_cover_whole_month(tmp_settings):
    cfg = replace(tmp_settings, business_date="2026-12-29")
    [run] = await _ask(cfg, "Lakukan tutup buku bulanan")
    [apv] = run["approvals"]
    with db.session(cfg.database_path) as conn:
        n, qty = conn.execute("SELECT COUNT(*), SUM(qty) FROM transactions WHERE substr(date,1,7) = '2026-12'").fetchone()
    assert (apv["payload"]["total_transactions"], apv["payload"]["total_portions"]) == (n, qty)
    assert apv["title"] == "Tutup Buku Bulanan (Desember 2026)"


@pytest.mark.asyncio
async def test_audit_does_not_propose_closing(tmp_settings):
    runs = await _ask(
        tmp_settings,
        "Audit anomali transaksi dan rekonsiliasi stok hari ini",
        "Bagaimana saran untuk meningkatkan penjualan warung minggu ini?",
    )
    assert [r["approvals"] for r in runs] == [[], []]
    assert "Saran Praktis" in runs[1]["summary"]
