"""Pengujian v4: pengecekan kesehatan backend dan pemulihan sesi agen yang terputus."""
from __future__ import annotations

import pytest

from app import db, seed
from app.agent.scope_guard import check_false_execution_claims
from app.main import create_app


@pytest.mark.asyncio
async def test_health_reports_database_and_mode(api_client):
    client, _app = api_client
    body = (await client.get("/api/health")).json()
    assert body["status"] == "ok"
    assert body["database"]["integrity"] == "ok"
    assert body["database"]["rows"]["menu"] == 10
    assert body["agent_mode"] == "rules"


def test_interrupted_run_does_not_lock_agent(tmp_settings):
    seed.seed(tmp_settings.database_path, "2026-06-15")
    with db.session(tmp_settings.database_path) as conn:
        conn.execute(
            "INSERT INTO agent_runs (id, command, status, mode, business_date, plan_json, created_at, updated_at) "
            "VALUES ('RUN-MACET', 'Tutup buku', 'running', 'rules', '2026-06-15', '[]', ?, ?)",
            (db.now_iso(), db.now_iso()),
        )
    app = create_app(settings=tmp_settings)
    assert app.state.runner.has_active_run() is None


def test_false_execution_claim_blocked_even_without_pending_approval():
    assert check_false_execution_claims("Pesanan sudah dikirim ke pemasok.")
    assert check_false_execution_claims("Buku harian sudah resmi ditutup.")
    assert not check_false_execution_claims("Buku harian sudah ditutup.", closing_already_done=True)
    assert not check_false_execution_claims("Draf tutup buku menunggu persetujuan Anda.")
