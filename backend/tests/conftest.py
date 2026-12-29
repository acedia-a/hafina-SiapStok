"""Fixtures bersama untuk pytest SiapStok (SQLite sementara + in-memory loopback webhook)."""
from __future__ import annotations

from pathlib import Path

import httpx
import pytest
import pytest_asyncio

from app.config import Settings
from app.main import create_app


class _LoopbackTransport(httpx.AsyncBaseTransport):
    """Arahkan panggilan webhook ke 127.0.0.1 langsung ke ASGI app dalam memori."""

    def __init__(self) -> None:
        self.asgi: httpx.ASGITransport | None = None

    async def handle_async_request(self, request: httpx.Request) -> httpx.Response:
        if self.asgi is None:
            raise RuntimeError("ASGI transport belum terpasang")
        return await self.asgi.handle_async_request(request)


@pytest.fixture
def tmp_settings(tmp_path: Path) -> Settings:
    return Settings(
        groq_api_key="",
        database_path=tmp_path / "siapstok_test.db",
        cache_dir=tmp_path / "cache",
        env_path=tmp_path / ".env",
        business_date="2026-06-15",
        auto_reseed_daily=False,
        webhook_secret="rahasia-uji-2026",
        port=8000,
        max_runs_per_hour=30,
        frontend_dist=tmp_path / "no_dist",
    )


@pytest_asyncio.fixture
async def api_client(tmp_settings: Settings):
    loopback = _LoopbackTransport()
    app = create_app(settings=tmp_settings, transport=loopback)
    asgi = httpx.ASGITransport(app=app)
    loopback.asgi = asgi
    async with httpx.AsyncClient(transport=asgi, base_url="http://testserver") as client:
        yield client, app
    await app.state.http.aclose()
