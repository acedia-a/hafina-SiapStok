"""Konfigurasi aplikasi SiapStok (immutable Settings)."""
from __future__ import annotations

import os
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from functools import lru_cache
from pathlib import Path

from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parent.parent
WIB = timezone(timedelta(hours=7))

DEFAULT_MODEL_PREFERENCE: tuple[str, ...] = (
    "llama-3.3-70b-versatile",
    "qwen/qwen3-32b",
    "openai/gpt-oss-120b",
    "llama-3.1-8b-instant",
)


def today_wib() -> str:
    """Tanggal hari ini di zona waktu WIB (UTC+7), format ISO YYYY-MM-DD."""
    return datetime.now(WIB).date().isoformat()


def _parse_bool(val: str | None, default: bool) -> bool:
    if val is None or not val.strip():
        return default
    return val.strip().lower() in {"1", "true", "yes", "ya", "on"}


def _parse_tuple(val: str | None, default: tuple[str, ...]) -> tuple[str, ...]:
    if val is None or not val.strip():
        return default
    items = tuple(p.strip() for p in val.split(",") if p.strip())
    return items or default


@dataclass(frozen=True)
class Settings:
    # LLM (Groq OpenAI-compatible)
    groq_api_key: str = ""
    groq_base_url: str = "https://api.groq.com/openai/v1"
    model_pin: str = ""
    model_preference: tuple[str, ...] = DEFAULT_MODEL_PREFERENCE
    model_refresh_hours: float = 6.0
    llm_timeout: float = 30.0
    cache_dir: Path = ROOT / "data" / "cache"
    env_path: Path = ROOT / ".env"

    # Database & Bisnis Demo
    database_path: Path = ROOT / "data" / "siapstok.db"
    business_name: str = "Toko Hafina"
    owner_name: str = "Pemilik Hafina"
    business_date: str = ""
    auto_reseed_daily: bool = False

    # Webhook & Server
    supplier_webhook_url: str = ""
    webhook_secret: str = ""
    port: int = 8000
    cors_origins: tuple[str, ...] = ("*",)
    frontend_dist: Path = ROOT.parent / "frontend" / "dist"

    # Batas Agen & Restock
    max_runs_per_hour: int = 30
    agent_max_turns: int = 12
    safety_pct: float = 15.0

    @property
    def date_locked(self) -> bool:
        """Tanggal simulasi dikunci lewat BUSINESS_DATE (untuk demo atau pengujian)."""
        return bool(self.business_date.strip())

    @property
    def llm_enabled(self) -> bool:
        return bool(self.groq_api_key.strip())


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    load_dotenv(ROOT / ".env", override=False)
    db_raw = os.getenv("DATABASE_PATH", "").strip()
    cache_raw = os.getenv("CACHE_DIR", "").strip()
    dist_raw = os.getenv("FRONTEND_DIST", "").strip()
    return Settings(
        groq_api_key=os.getenv("GROQ_API_KEY", "").strip(),
        groq_base_url=os.getenv("GROQ_BASE_URL", "https://api.groq.com/openai/v1").strip().rstrip("/"),
        model_pin=(os.getenv("GROQ_MODEL_PIN") or os.getenv("GROQ_MODEL") or "").strip(),
        model_preference=_parse_tuple(os.getenv("GROQ_MODEL_PREFERENCE"), DEFAULT_MODEL_PREFERENCE),
        model_refresh_hours=float(os.getenv("GROQ_MODEL_REFRESH_HOURS", "6")),
        llm_timeout=float(os.getenv("LLM_TIMEOUT", "30")),
        cache_dir=Path(cache_raw) if cache_raw else ROOT / "data" / "cache",
        database_path=Path(db_raw) if db_raw else ROOT / "data" / "siapstok.db",
        business_name=os.getenv("BUSINESS_NAME", "Toko Hafina").strip(),
        owner_name=os.getenv("OWNER_NAME", "Pemilik Hafina").strip(),
        business_date=os.getenv("BUSINESS_DATE", "").strip(),
        auto_reseed_daily=_parse_bool(os.getenv("AUTO_RESEED_DAILY"), False),
        supplier_webhook_url=os.getenv("SUPPLIER_WEBHOOK_URL", "").strip(),
        webhook_secret=os.getenv("WEBHOOK_SECRET", "").strip(),
        port=int(os.getenv("PORT", "8000")),
        cors_origins=_parse_tuple(os.getenv("CORS_ORIGINS"), ("*",)),
        frontend_dist=Path(dist_raw) if dist_raw else ROOT.parent / "frontend" / "dist",
        max_runs_per_hour=int(os.getenv("MAX_RUNS_PER_HOUR", "30")),
        agent_max_turns=int(os.getenv("AGENT_MAX_TURNS", "12")),
        safety_pct=float(os.getenv("SAFETY_PCT", "15")),
    )
