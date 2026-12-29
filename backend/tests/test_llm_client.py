"""Pengujian klien LLM Groq untuk mode tool calling (tanpa response_format, failover, auth, cooldown)."""
from __future__ import annotations

import json

import httpx
import pytest
import respx

from app.config import Settings
from app.llm.client import LLMAuthError, LLMClient
from app.llm.model_manager import ModelManager


def _cfg(tmp_path, pref=("openai/gpt-oss-120b", "llama-3.3-70b-versatile")) -> Settings:
    return Settings(
        groq_api_key="gsk_test",
        groq_base_url="https://api.groq.com/openai/v1",
        model_preference=pref,
        cache_dir=tmp_path / "cache",
        database_path=tmp_path / "x.db",
    )


_SAMPLE_TOOLS = [
    {
        "type": "function",
        "function": {
            "name": "check_inventory",
            "description": "Cek stok",
            "parameters": {"type": "object", "properties": {}, "required": []},
        },
    }
]


@pytest.mark.asyncio
async def test_chat_with_tools_never_sends_response_format_and_drops_reasoning_effort_on_400(tmp_path):
    cfg = _cfg(tmp_path)
    seen_payloads: list[dict] = []

    def _handler(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content.decode())
        seen_payloads.append(body)
        assert "response_format" not in body
        if "reasoning_effort" in body:
            return httpx.Response(400, json={"error": {"message": "reasoning_effort not supported"}})
        return httpx.Response(200, json={"choices": [{"message": {"role": "assistant", "content": "ok"}}]})

    with respx.mock:
        respx.get("https://api.groq.com/openai/v1/models").mock(
            return_value=httpx.Response(
                200,
                json={"data": [{"id": "openai/gpt-oss-120b", "active": True, "context_window": 32768}]},
            )
        )
        respx.post("https://api.groq.com/openai/v1/chat/completions").mock(side_effect=_handler)

        async with httpx.AsyncClient() as http:
            client = LLMClient(cfg, http, ModelManager(cfg, http))
            msg, model = await client.chat_with_tools([{"role": "user", "content": "cek"}], _SAMPLE_TOOLS)
            assert model == "openai/gpt-oss-120b"
            assert msg["content"] == "ok"
            assert len(seen_payloads) == 2
            assert seen_payloads[0]["reasoning_effort"] == "low"
            assert "reasoning_effort" not in seen_payloads[1]


@pytest.mark.asyncio
async def test_chat_with_tools_failover_on_decommissioned_and_429(tmp_path):
    cfg = _cfg(tmp_path, pref=("model-gone", "model-rate", "model-ok"))

    with respx.mock:
        respx.get("https://api.groq.com/openai/v1/models").mock(
            return_value=httpx.Response(
                200,
                json={
                    "data": [
                        {"id": "model-gone", "active": True, "context_window": 32768},
                        {"id": "model-rate", "active": True, "context_window": 32768},
                        {"id": "model-ok", "active": True, "context_window": 32768},
                    ]
                },
            )
        )
        respx.post("https://api.groq.com/openai/v1/chat/completions").mock(
            side_effect=[
                httpx.Response(404, json={"error": {"code": "model_decommissioned", "message": "gone"}}),
                httpx.Response(429, headers={"retry-after": "30"}, json={"error": {"message": "rate limit"}}),
                httpx.Response(200, json={"choices": [{"message": {"role": "assistant", "content": "siap"}}]}),
            ]
        )

        async with httpx.AsyncClient() as http:
            mm = ModelManager(cfg, http)
            client = LLMClient(cfg, http, mm)
            msg, model = await client.chat_with_tools([{"role": "user", "content": "halo"}], _SAMPLE_TOOLS)
            assert model == "model-ok"
            assert msg["content"] == "siap"


@pytest.mark.asyncio
async def test_chat_with_tools_401_raises_auth_error(tmp_path):
    cfg = _cfg(tmp_path, pref=("llama-3.3-70b-versatile",))
    with respx.mock:
        respx.get("https://api.groq.com/openai/v1/models").mock(
            return_value=httpx.Response(
                200,
                json={"data": [{"id": "llama-3.3-70b-versatile", "active": True, "context_window": 32768}]},
            )
        )
        respx.post("https://api.groq.com/openai/v1/chat/completions").mock(
            return_value=httpx.Response(401, json={"error": {"message": "invalid api key"}})
        )
        async with httpx.AsyncClient() as http:
            client = LLMClient(cfg, http, ModelManager(cfg, http))
            with pytest.raises(LLMAuthError):
                await client.chat_with_tools([{"role": "user", "content": "halo"}], _SAMPLE_TOOLS)
