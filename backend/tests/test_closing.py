"""Tutup buku harus merekap satu bulan penuh dan tetap bisa dipakai di awal bulan."""
import pytest
from dataclasses import replace
import httpx

from app import db
from app.agent import tools
from app.domain.closing import requested_month, resolve_period
from app.main import create_app


@pytest.mark.parametrize("today,asked,expected", [
    ("2027-01-08", "2026-12-15", ("2026-12-01", "2026-12-31")),
    ("2027-01-25", None, ("2027-01-01", "2027-01-25")),
    ("2027-01-25", "2027-01-01", ("2027-01-01", "2027-01-25")),
    ("2026-12-28", None, ("2026-12-01", "2026-12-28")),
    ("2026-12-28", "2026-11-01", ("2026-11-01", "2026-11-30")),
    ("2027-03-10", "2027-02-01", ("2027-02-01", "2027-02-28")),
])
def test_period(today, asked, expected):
    assert tuple(d.isoformat() for d in resolve_period(today, asked)) == expected


@pytest.mark.parametrize("today,asked,reason", [
    ("2027-01-08", None, "masih berjalan"),
    ("2027-01-08", "2027-01-01", "masih berjalan"),
    ("2027-01-08", "2027-02-01", "belum berjalan"),
    ("2027-01-08", "2026-11-01", "tidak bisa ditutup lagi"),
    ("2026-12-28", "2026-10-01", "tidak bisa ditutup lagi"),
])
def test_unfinished_and_expired_period_rejected(today, asked, reason):
    with pytest.raises(ValueError, match=reason):
        resolve_period(today, asked)


@pytest.mark.parametrize("command,expected", [
    ("Tutup buku Januari", "2027-01-01"),
    ("tutup buku bulan Desember 2026", "2026-12-01"),
    ("tutup buku desember", "2026-12-01"),
    ("tutup buku februari", "2027-02-01"),
    ("tutup buku bulan ini", "2027-01-01"),
    ("tutup buku bulan lalu", "2026-12-01"),
    ("tutup buku 2027-01", "2027-01-01"),
    ("Lakukan tutup buku bulanan", None),
])
def test_requested_month(command, expected):
    assert requested_month(command, "2027-01-08") == expected


@pytest.mark.asyncio
async def test_early_january_scenario(tmp_settings):
    """Di Januari: tanpa bulan / Januari ditolak, November ditolak, Desember / bulan lalu diusulkan."""
    app = create_app(settings=replace(tmp_settings, business_date="2027-01-08"))
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://t") as c:
        async def ask(command):
            return (await c.post("/api/runs?wait=true", json={"command": command})).json()

        plain = await ask("Lakukan tutup buku bulanan")
        assert plain["approvals"] == [] and plain["status"] == "completed"
        assert plain["summary"].startswith("**Tutup Buku Ditolak**") and "masih berjalan" in plain["summary"]
        assert "tutup buku Desember" in plain["summary"]

        january = await ask("Tutup buku Januari 2027")
        assert january["approvals"] == [] and january["status"] == "completed"
        assert january["summary"].startswith("**Tutup Buku Ditolak**") and "masih berjalan" in january["summary"]

        november = await ask("Tutup buku November")
        assert november["approvals"] == [] and november["status"] == "completed"
        assert november["summary"].startswith("**Tutup Buku Ditolak**") and "tidak bisa ditutup lagi" in november["summary"]

        december = await ask("Tutup buku Desember")
        [apv] = december["approvals"]
        assert apv["payload"]["closing_month"] == "2026-12"
        await c.post(f"/api/approvals/{apv['id']}/approve", json={})

        again = await ask("Tutup buku bulan lalu")
        assert again["approvals"] == [] and "sudah dilakukan" in again["summary"]


@pytest.mark.parametrize("command,llm_date,status", [
    ("Lakukan tutup buku bulanan", "2026-12-31", "di_luar_jadwal"),
    ("Lakukan tutup buku bulanan", "2027-01-08", "di_luar_jadwal"),
    ("Tutup buku Januari", "2026-12-31", "di_luar_jadwal"),
    ("Tutup buku Januari", None, "di_luar_jadwal"),
    ("Tutup buku November", "2026-12-31", "di_luar_jadwal"),
    ("Tutup buku Desember", "2027-01-08", "menunggu_persetujuan"),
    ("Tutup buku bulan lalu", None, "menunggu_persetujuan"),
])
def test_llm_date_cannot_override_owner_command(tmp_settings, command, llm_date, status):
    cfg = replace(tmp_settings, business_date="2027-01-08")
    create_app(settings=cfg)
    with db.session(cfg.database_path) as conn:
        conn.execute(
            "INSERT INTO agent_runs (id, command, status, mode, business_date, plan_json, created_at, updated_at) "
            "VALUES ('RUN-t', ?, 'running', 'llm', '2027-01-08', '[]', '', '')", (command,))
        _, result = tools.execute_tool(
            conn, tools.ToolContext("RUN-t", "2027-01-08"), "propose_daily_closing", {"date": llm_date})
    assert result["status"] == status


@pytest.mark.asyncio
@pytest.mark.parametrize("today,command,expected_month", [
    ("2027-01-07", "Tutup buku Desember", "2026-12"),
    ("2027-01-10", "Tutup buku bulan lalu", "2026-12"),
    ("2027-01-17", "Tutup buku Desember 2026", "2026-12"),
    ("2026-12-28", "Lakukan tutup buku bulanan", "2026-12"),
])
async def test_monthly_closing_totals_and_once_per_month(tmp_settings, today, command, expected_month):
    cfg = replace(tmp_settings, business_date=today)
    app = create_app(settings=cfg)
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://t") as c:
        run = (await c.post("/api/runs?wait=true", json={"command": command})).json()
        [apv] = run["approvals"]
        p = apv["payload"]
        with db.session(cfg.database_path) as conn:
            n, qty, rev = conn.execute(
                "SELECT COUNT(*), SUM(t.qty), SUM(COALESCE(t.amount, t.qty*m.price)) FROM transactions t "
                "JOIN menu m ON m.id=t.menu_id WHERE substr(t.date,1,7)=?", (expected_month,)).fetchone()
        assert (p["total_transactions"], p["total_portions"], p["estimated_revenue"]) == (n, qty, rev)
        assert (await c.get("/api/status")).json()["daily_closed"] is False
        assert (await c.post(f"/api/approvals/{apv['id']}/approve", json={})).status_code == 200
        assert (await c.get("/api/status")).json()["daily_closed"] is True
        again = (await c.post("/api/runs?wait=true", json={"command": command})).json()
        assert again["approvals"] == [] and "sudah dilakukan" in again["summary"]
