"""Pengujian integrasi alur agen mode aturan (deterministic fallback) + gerbang HITL + webhook."""
from __future__ import annotations

import httpx
import pytest

from app.config import Settings
from app.main import create_app


@pytest.mark.asyncio
async def test_full_agent_run_and_hitl_lifecycle(api_client):
    client, _app = api_client

    # 1. Jalankan perintah lengkap
    resp = await client.post(
        "/api/runs?wait=true",
        json={"command": "Tutup buku bulan lalu dan siapkan restock besok"},
    )
    assert resp.status_code == 200
    run = resp.json()
    assert run["status"] == "awaiting_approval"
    assert run["mode"] == "rules"
    assert len(run["plan"]) >= 3
    assert any(s["kind"] == "plan" for s in run["steps"])
    assert any(s["tool_name"] == "calculate_restock" for s in run["steps"])
    assert len(run["approvals"]) == 4  # 1 daily_closing + 3 PO

    # 2. Sebelum disetujui: belum ada PO dan belum ada kotak masuk pemasok
    assert (await client.get("/api/purchase-orders")).json()["purchase_orders"] == []
    assert (await client.get("/api/mock-supplier/inbox")).json()["inbox"] == []

    # 3. Sunting qty pada PO pertama lalu setujui -> status 'edited' + webhook masuk inbox
    po_approvals = [a for a in run["approvals"] if a["kind"] == "purchase_order"]
    closing_apv = next(a for a in run["approvals"] if a["kind"] == "daily_closing")

    first_po = po_approvals[0]
    first_item = first_po["payload"]["items"][0]
    edited_qty = first_item["qty"] + first_item["pack_size"]
    apv_resp = await client.post(
        f"/api/approvals/{first_po['id']}/approve",
        json={
            "payload": {
                "items": [{"ingredient_id": first_item["ingredient_id"], "qty": edited_qty}],
                "note": "Kirim sebelum jam 8 pagi",
            }
        },
    )
    assert apv_resp.status_code == 200
    body = apv_resp.json()
    assert body["approval"]["status"] == "edited"
    assert body["purchase_order"]["id"] == "PO-0001"
    assert body["purchase_order"]["webhook_status"] == "sent"
    assert body["webhook_event"]["ok"] is True

    # Verifikasi mock supplier inbox menerima payload & signature HMAC valid
    inbox = (await client.get("/api/mock-supplier/inbox")).json()["inbox"]
    assert len(inbox) == 1
    assert inbox[0]["po_id"] == "PO-0001"
    assert inbox[0]["signature_valid"] is True

    # 4. Keputusan ganda harus ditolak (409)
    dup_resp = await client.post(f"/api/approvals/{first_po['id']}/approve", json={})
    assert dup_resp.status_code == 409

    # 5. Menurunkan semua item ke 0 harus ditolak (400)
    second_po = po_approvals[1]
    zero_items = [{"ingredient_id": it["ingredient_id"], "qty": 0} for it in second_po["payload"]["items"]]
    zero_resp = await client.post(
        f"/api/approvals/{second_po['id']}/approve",
        json={"payload": {"items": zero_items}},
    )
    assert zero_resp.status_code == 400

    # 6. Tolak PO kedua dengan alasan
    rej_resp = await client.post(
        f"/api/approvals/{second_po['id']}/reject",
        json={"reason": "Stok masih cukup dari pasar lokal"},
    )
    assert rej_resp.status_code == 200
    assert rej_resp.json()["approval"]["status"] == "rejected"

    # 7. Setujui PO ketiga dan Tutup Buku -> run otomatis selesai ('completed')
    assert (await client.post(f"/api/approvals/{po_approvals[2]['id']}/approve", json={})).status_code == 200
    assert (await client.post(f"/api/approvals/{closing_apv['id']}/approve", json={})).status_code == 200

    final_run = (await client.get(f"/api/runs/{run['id']}")).json()
    assert final_run["status"] == "completed"

    status_info = (await client.get("/api/status")).json()
    assert status_info["daily_closed"] is True
    assert status_info["pending_approvals"] == 0


@pytest.mark.asyncio
async def test_closing_only_and_reset_and_stock_patch(api_client):
    client, _app = api_client

    # Perintah khusus tutup buku saja
    resp = await client.post(
        "/api/runs?wait=true",
        json={"command": "Audit anomali transaksi dan tutup buku bulan lalu"},
    )
    assert resp.status_code == 200
    run = resp.json()
    kinds = [a["kind"] for a in run["approvals"]]
    assert kinds == ["daily_closing"]

    # Update stok akhir I01 via PATCH
    patch_resp = await client.patch("/api/stock-counts/2026-06-15/I01", json={"closing": 25})
    assert patch_resp.status_code == 200
    assert patch_resp.json()["updated"]["closing"] == 25

    # Reset demo membersihkan seluruh run & approval
    reset_resp = await client.post("/api/demo/reset")
    assert reset_resp.status_code == 200
    assert (await client.get("/api/runs")).json()["runs"] == []
    assert (await client.get("/api/approvals")).json()["approvals"] == []


@pytest.mark.asyncio
async def test_rate_limit_enforced(tmp_path):
    cfg = Settings(
        groq_api_key="",
        database_path=tmp_path / "rl.db",
        cache_dir=tmp_path / "cache",
        business_date="2026-06-15",
        auto_reseed_daily=False,
        frontend_dist=tmp_path / "no_dist",
        max_runs_per_hour=1,
    )
    app = create_app(settings=cfg)
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://testserver") as client:
        r1 = await client.post("/api/runs?wait=true", json={"command": "Cek tutup buku bulan lalu"})
        assert r1.status_code == 200
        r2 = await client.post("/api/runs?wait=true", json={"command": "Cek restock besok"})
        assert r2.status_code == 429
    await app.state.http.aclose()


@pytest.mark.asyncio
async def test_greeting_and_market_queries_do_not_trigger_po(api_client):
    client, _app = api_client

    for greet in ("hai", "hi", "Halo!"):
        r = await client.post("/api/runs?wait=true", json={"command": greet})
        assert r.status_code == 200
        body = r.json()
        assert body["approvals"] == []
        assert "siapstok" in body["summary"].lower() or "halo" in body["summary"].lower()

    m = await client.post(
        "/api/runs?wait=true",
        json={"command": "Rekomendasi toko pemasok bahan baku di Pekanbaru"},
    )
    assert m.status_code == 200
    m_body = m.json()
    assert m_body["approvals"] == []
    assert "pemasok" in m_body["summary"].lower()
