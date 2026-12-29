"""Pengujian loop tool calling LLM, guardrail angka/etika, dan fallback mid-run dengan respx."""
from __future__ import annotations

import json

import httpx
import pytest
import respx

from app.config import Settings
from app.main import create_app


def _llm_settings(tmp_path) -> Settings:
    return Settings(
        groq_api_key="gsk_test_fake_key",
        groq_base_url="https://api.groq.com/openai/v1",
        model_preference=("llama-3.3-70b-versatile", "llama-3.1-8b-instant"),
        database_path=tmp_path / "llm_test.db",
        cache_dir=tmp_path / "cache",
        business_date="2026-06-15",
        auto_reseed_daily=False,
        frontend_dist=tmp_path / "no_dist",
    )


def _models_payload():
    return {
        "data": [
            {"id": "llama-3.3-70b-versatile", "active": True, "context_window": 32768},
            {"id": "llama-3.1-8b-instant", "active": True, "context_window": 32768},
        ]
    }


def _tc(call_id: str, name: str, args: dict) -> dict:
    return {
        "id": call_id,
        "type": "function",
        "function": {"name": name, "arguments": json.dumps(args)},
    }


@pytest.mark.asyncio
async def test_llm_tool_loop_happy_path_and_guardrail_retry(tmp_path):
    cfg = _llm_settings(tmp_path)

    with respx.mock(assert_all_called=False) as mock:
        mock.get("https://api.groq.com/openai/v1/models").mock(
            return_value=httpx.Response(200, json=_models_payload())
        )
        # Turn 1: create_plan + get_sales_summary
        # Turn 2: propose_daily_closing
        # Turn 3: halusinasi angka -> guardrail minta revisi
        # Turn 4: ringkasan valid tanpa angka karangan
        mock.post("https://api.groq.com/openai/v1/chat/completions").mock(
            side_effect=[
                httpx.Response(
                    200,
                    json={
                        "choices": [
                            {
                                "message": {
                                    "role": "assistant",
                                    "content": "",
                                    "tool_calls": [
                                        _tc("c1", "create_plan", {"steps": ["Cek penjualan", "Ajukan tutup buku"]}),
                                        _tc("c2", "get_sales_summary", {}),
                                    ],
                                }
                            }
                        ]
                    },
                ),
                httpx.Response(
                    200,
                    json={
                        "choices": [
                            {
                                "message": {
                                    "role": "assistant",
                                    "content": "",
                                    "tool_calls": [_tc("c3", "propose_daily_closing", {})],
                                }
                            }
                        ]
                    },
                ),
                httpx.Response(
                    200,
                    json={
                        "choices": [
                            {
                                "message": {
                                    "role": "assistant",
                                    "content": "Omzet hari ini mencapai Rp999.999.999 dan karyawan diduga mencuri stok.",
                                }
                            }
                        ]
                    },
                ),
                httpx.Response(
                    200,
                    json={
                        "choices": [
                            {
                                "message": {
                                    "role": "assistant",
                                    "content": "Rekap penjualan selesai dan draf tutup buku telah masuk ke antrean Persetujuan untuk ditinjau pemilik.",
                                }
                            }
                        ]
                    },
                ),
            ]
        )

        app = create_app(settings=cfg)
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://testserver") as client:
            resp = await client.post("/api/runs?wait=true", json={"command": "Tutup buku bulan lalu"})
            assert resp.status_code == 200
            run = resp.json()
            assert run["mode"] == "llm"
            assert run["model"] == "llama-3.3-70b-versatile"
            assert run["status"] == "awaiting_approval"
            assert "999.999.999" not in run["summary"]
            assert "mencuri" not in run["summary"].lower()
            assert len(run["approvals"]) == 1
        await app.state.http.aclose()


@pytest.mark.asyncio
async def test_llm_mid_run_failure_falls_back_to_rules(tmp_path):
    cfg = _llm_settings(tmp_path)

    with respx.mock(assert_all_called=False) as mock:
        mock.get("https://api.groq.com/openai/v1/models").mock(
            return_value=httpx.Response(200, json=_models_payload())
        )
        # Turn 1 berhasil panggil create_plan + get_sales_summary, lalu Groq 503 terus
        mock.post("https://api.groq.com/openai/v1/chat/completions").mock(
            side_effect=[
                httpx.Response(
                    200,
                    json={
                        "choices": [
                            {
                                "message": {
                                    "role": "assistant",
                                    "content": "",
                                    "tool_calls": [
                                        _tc("c1", "create_plan", {"steps": ["Rekap hari ini", "Restock besok"]}),
                                        _tc("c2", "get_sales_summary", {}),
                                    ],
                                }
                            }
                        ]
                    },
                ),
                httpx.Response(503, json={"error": {"message": "service down"}}),
                httpx.Response(503, json={"error": {"message": "service down"}}),
                httpx.Response(503, json={"error": {"message": "service down"}}),
                httpx.Response(503, json={"error": {"message": "service down"}}),
            ]
        )

        app = create_app(settings=cfg)
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://testserver") as client:
            resp = await client.post(
                "/api/runs?wait=true",
                json={"command": "Tutup buku bulan lalu dan siapkan restock besok"},
            )
            assert resp.status_code == 200
            run = resp.json()
            assert run["mode"] == "llm+rules"
            assert run["status"] == "awaiting_approval"
            assert any(s["kind"] == "fallback" for s in run["steps"])
            # get_sales_summary tidak dipanggil dua kali
            sales_calls = [s for s in run["steps"] if s["tool_name"] == "get_sales_summary"]
            assert len(sales_calls) == 1
            assert len(run["approvals"]) == 4
        await app.state.http.aclose()


@pytest.mark.asyncio
async def test_llm_market_price_supplier_competitor_and_greeting_pass_guardrails(tmp_path):
    cfg = _llm_settings(tmp_path)

    with respx.mock(assert_all_called=False) as mock:
        mock.get("https://api.groq.com/openai/v1/models").mock(
            return_value=httpx.Response(200, json=_models_payload())
        )
        mock.post("https://api.groq.com/openai/v1/chat/completions").mock(
            side_effect=[
                httpx.Response(
                    200,
                    json={
                        "choices": [
                            {
                                "message": {
                                    "role": "assistant",
                                    "content": "Hai! Ada yang bisa saya bantu untuk Toko Hafina hari ini?",
                                }
                            }
                        ]
                    },
                ),
                httpx.Response(
                    200,
                    json={
                        "choices": [
                            {
                                "message": {
                                    "role": "assistant",
                                    "content": (
                                        "**Kisaran Harga Pasar & Pembanding**\n"
                                        "- Tepung terigu di pasar grosir berkisar Rp14.000/kg.\n"
                                        "- Harga jual Bolu Kemojo di toko saingan berkisar Rp25.000 sampai Rp30.000 per kotak (selisih sekitar 20%).\n"
                                        "- Estimasi umum; cek langsung pemasok lokal Pekanbaru."
                                    ),
                                }
                            }
                        ]
                    },
                ),
            ]
        )

        app = create_app(settings=cfg)
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://testserver") as client:
            r_greet = await client.post("/api/runs?wait=true", json={"command": "hai"})
            assert r_greet.status_code == 200
            greet = r_greet.json()
            assert greet["mode"] == "llm"
            assert "hai!" in greet["summary"].lower()

            r_market = await client.post(
                "/api/runs?wait=true",
                json={"command": "Berapa harga pasar tepung terigu dan harga jual Bolu Kemojo di toko saingan?"},
            )
            assert r_market.status_code == 200
            market = r_market.json()
            assert market["mode"] == "llm"
            assert not any(s["kind"] == "fallback" for s in market["steps"])
            assert "Rp14.000" in market["summary"]
            assert "Rp25.000" in market["summary"]
        await app.state.http.aclose()
