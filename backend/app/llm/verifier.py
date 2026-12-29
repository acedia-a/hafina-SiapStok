"""Verifikasi koneksi API Groq secara langsung, penyensoran kunci, dan penyimpanan runtime/.env."""
from __future__ import annotations

import re
import time
from dataclasses import replace
from pathlib import Path

import httpx

from ..config import Settings
from .model_manager import _MIN_CONTEXT, rank_models

_KEY_LINE_RE = re.compile(r"^\s*GROQ_API_KEY\s*=.*$", re.M)


def mask_api_key(key: str) -> str:
    """Sensor kunci API agar aman ditampilkan di layar / video demo (mis. 'gsk_abcd••••wxyz')."""
    k = (key or "").strip()
    if not k:
        return ""
    if len(k) <= 10:
        return k[:3] + "•" * max(4, len(k) - 3)
    return f"{k[:7]}••••••••{k[-4:]}"


def validate_key_format(key: str) -> str | None:
    """Periksa format dasar kunci API Groq sebelum melakukan panggilan jaringan."""
    k = (key or "").strip()
    if not k:
        return "Kunci API Groq tidak boleh kosong."
    if any(ch.isspace() for ch in k):
        return "Kunci API tidak boleh mengandung spasi atau baris baru."
    if len(k) < 20:
        return "Kunci API terlalu pendek. Kunci API Groq umumnya diawali 'gsk_' dan terdiri dari ~56 karakter."
    if not k.startswith("gsk_"):
        return "Format kunci tidak dikenali: kunci API Groq seharusnya diawali dengan 'gsk_'."
    return None


async def verify_groq_connection(
    http: httpx.AsyncClient,
    settings: Settings,
    api_key_override: str | None = None,
    model_pin_override: str | None = None,
) -> dict:
    """Uji keterhubungan nyata ke Groq API (/models + uji chat singkat 1 token)."""
    key = (api_key_override if api_key_override is not None else settings.groq_api_key).strip()
    pin = (model_pin_override if model_pin_override is not None else settings.model_pin).strip()

    fmt_err = validate_key_format(key)
    if fmt_err:
        return {
            "ok": False,
            "error_code": "invalid_format",
            "message": fmt_err,
            "key_masked": mask_api_key(key),
        }

    headers = {"Authorization": f"Bearer {key}"}
    t0 = time.perf_counter()

    # 1. Ambil daftar model aktif dari GET /models
    try:
        resp = await http.get(
            f"{settings.groq_base_url}/models",
            headers=headers,
            timeout=min(settings.llm_timeout, 15.0),
        )
    except httpx.TimeoutException:
        return {
            "ok": False,
            "error_code": "timeout",
            "message": "Waktu koneksi ke server Groq habis (timeout). Periksa koneksi internet Anda.",
            "key_masked": mask_api_key(key),
        }
    except httpx.HTTPError as e:
        return {
            "ok": False,
            "error_code": "network_error",
            "message": f"Tidak dapat menghubungi server Groq ({type(e).__name__}). Pastikan perangkat terhubung ke internet.",
            "key_masked": mask_api_key(key),
        }

    if resp.status_code in (401, 403):
        return {
            "ok": False,
            "error_code": "unauthorized",
            "message": "Kunci API ditolak oleh Groq (HTTP 401/403). Pastikan kunci disalin utuh dan belum dihapus di console.groq.com.",
            "key_masked": mask_api_key(key),
        }
    if resp.status_code == 429:
        return {
            "ok": False,
            "error_code": "rate_limit",
            "message": "Kunci API valid, namun sedang terkena batas laju (HTTP 429). Tunggu beberapa saat lalu coba lagi.",
            "key_masked": mask_api_key(key),
        }
    if resp.status_code >= 400:
        return {
            "ok": False,
            "error_code": f"http_{resp.status_code}",
            "message": f"Server Groq mengembalikan HTTP {resp.status_code}.",
            "key_masked": mask_api_key(key),
        }

    models_raw = resp.json().get("data", [])
    ranked = rank_models(models_raw, settings.model_preference, pin)
    if not ranked:
        return {
            "ok": False,
            "error_code": "no_compatible_model",
            "message": f"Terhubung ke Groq, tetapi tidak ditemukan model chat aktif dengan konteks >= {_MIN_CONTEXT}.",
            "key_masked": mask_api_key(key),
        }

    if pin and pin not in [m.get("id") for m in models_raw]:
        return {
            "ok": False,
            "error_code": "pinned_model_not_found",
            "message": f"Model pilihan '{pin}' tidak ditemukan pada daftar model aktif Groq.",
            "key_masked": mask_api_key(key),
            "available_models": ranked[:8],
        }

    selected_model = ranked[0]

    # 2. Uji panggilan chat ringan (ping 5 token) untuk memastikan akses inferensi berfungsi
    probe_payload = {
        "model": selected_model,
        "messages": [{"role": "user", "content": "Balas satu kata: siap"}],
        "max_completion_tokens": 8,
        "temperature": 0.0,
    }
    try:
        chat_resp = await http.post(
            f"{settings.groq_base_url}/chat/completions",
            headers=headers,
            json=probe_payload,
            timeout=min(settings.llm_timeout, 15.0),
        )
        if chat_resp.status_code in (401, 403):
            return {
                "ok": False,
                "error_code": "unauthorized",
                "message": "Kunci API ditolak saat menguji chat completions.",
                "key_masked": mask_api_key(key),
            }
        # Jika 429 pada model pertama, koneksi & autentikasi tetap terbukti valid
        chat_ok = chat_resp.status_code in (200, 429)
    except httpx.HTTPError:
        chat_ok = False

    latency_ms = int((time.perf_counter() - t0) * 1000)
    if not chat_ok:
        return {
            "ok": False,
            "error_code": "chat_probe_failed",
            "message": f"Daftar model berhasil diambil, tetapi uji inferensi pada '{selected_model}' gagal.",
            "key_masked": mask_api_key(key),
            "available_models": ranked[:8],
        }

    return {
        "ok": True,
        "message": f"Terhubung ke Groq API ({latency_ms} ms). Model utama siap digunakan: {selected_model}.",
        "key_masked": mask_api_key(key),
        "selected_model": selected_model,
        "available_models": ranked[:8],
        "total_compatible_models": len(ranked),
        "latency_ms": latency_ms,
    }


def write_key_to_dotenv(env_path: Path, api_key: str, model_pin: str = "") -> None:
    """Simpan atau hapus GROQ_API_KEY (dan GROQ_MODEL_PIN) pada berkas .env lokal secara aman."""
    env_path.parent.mkdir(parents=True, exist_ok=True)
    text = env_path.read_text(encoding="utf-8") if env_path.is_file() else ""

    new_line = f"GROQ_API_KEY={api_key.strip()}"
    if _KEY_LINE_RE.search(text):
        text = _KEY_LINE_RE.sub(new_line, text, count=1)
    else:
        sep = "" if (not text or text.endswith("\n")) else "\n"
        text = f"{text}{sep}{new_line}\n"

    pin_re = re.compile(r"^\s*GROQ_MODEL_PIN\s*=.*$", re.M)
    pin_line = f"GROQ_MODEL_PIN={model_pin.strip()}"
    if pin_re.search(text):
        text = pin_re.sub(pin_line, text, count=1)
    elif model_pin.strip():
        text = f"{text}{pin_line}\n"

    env_path.write_text(text, encoding="utf-8")


def apply_runtime_llm_settings(
    app_state,
    api_key: str,
    model_pin: str = "",
    source: str = "runtime",
    verification: dict | None = None,
) -> Settings:
    """Perbarui Settings immutable pada seluruh komponen aplikasi tanpa perlu restart server."""
    old: Settings = app_state.settings
    updated = replace(old, groq_api_key=api_key.strip(), model_pin=model_pin.strip())
    app_state.settings = updated
    app_state.models.s = updated
    app_state.models._models = []
    app_state.models._fetched_at = 0.0
    app_state.models._bad = {}
    app_state.llm.s = updated
    app_state.runner.settings = updated
    app_state.llm_key_source = source if api_key.strip() else "none"
    app_state.llm_last_verification = verification
    return updated
