"""Pengujian v2: anti-spam persetujuan dan pertanyaan kemampuan agen."""
from __future__ import annotations

import pytest


async def _run(client, command: str) -> dict:
    resp = await client.post("/api/runs?wait=true", json={"command": command})
    assert resp.status_code == 200
    return resp.json()


@pytest.mark.asyncio
async def test_closing_proposal_only_once(api_client):
    client, _app = api_client
    first = await _run(client, "Tutup buku bulan lalu")
    assert [a["kind"] for a in first["approvals"]] == ["daily_closing"]

    # Perintah yang sama tidak menambah antrean
    assert (await _run(client, "Tutup buku bulan lalu"))["approvals"] == []
    pending = (await client.get("/api/approvals?status=pending")).json()["approvals"]
    assert len(pending) == 1

    # Setelah disetujui, bulan yang sama tidak bisa ditutup lagi
    assert (await client.post(f"/api/approvals/{pending[0]['id']}/approve", json={})).status_code == 200
    again = await _run(client, "Tutup buku bulan lalu")
    assert again["approvals"] == []
    assert "hanya bisa ditutup 1 kali" in again["summary"]


@pytest.mark.asyncio
async def test_purchase_order_not_duplicated_per_supplier(api_client):
    client, _app = api_client
    first = await _run(client, "Siapkan restock besok")
    assert len(first["approvals"]) == 3
    assert (await _run(client, "Siapkan restock besok"))["approvals"] == []


@pytest.mark.asyncio
async def test_capability_question_is_not_answered_with_summary(api_client):
    client, _app = api_client
    run = await _run(client, "apa saja yang bisa kamu lakukan untuk membantu saya?")
    assert run["approvals"] == []
    assert "bisa saya bantu" in run["summary"]
    assert "Ringkasan Operasional" not in run["summary"]
