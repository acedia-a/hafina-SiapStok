"""Pengiriman webhook Purchase Order ke pemasok (atau endpoint mock lokal) dengan HMAC opsional."""
from __future__ import annotations

import hashlib
import hmac
import json
import logging

import httpx

from .. import db
from ..config import Settings

log = logging.getLogger("siapstok.webhook")


def sign_payload(secret: str, raw_body: bytes) -> str:
    digest = hmac.new(secret.encode("utf-8"), raw_body, hashlib.sha256).hexdigest()
    return f"sha256={digest}"


def verify_signature(secret: str, raw_body: bytes, header_sig: str | None) -> bool | None:
    if not secret:
        return None
    if not header_sig:
        return False
    expected = sign_payload(secret, raw_body)
    return hmac.compare_digest(expected, header_sig.strip())


def resolve_target_url(settings: Settings) -> str:
    if settings.supplier_webhook_url:
        return settings.supplier_webhook_url
    return f"http://127.0.0.1:{settings.port}/api/mock-supplier/webhook"


async def send_po(
    settings: Settings,
    http: httpx.AsyncClient,
    po_id: str,
    payload: dict,
) -> dict:
    """Kirim PO lewat HTTP POST, catat hasil ke `webhook_events`, dan perbarui status PO."""
    target_url = resolve_target_url(settings)
    raw_str = json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
    raw_bytes = raw_str.encode("utf-8")

    headers = {
        "Content-Type": "application/json",
        "X-SiapStok-PO": po_id,
    }
    if settings.webhook_secret:
        headers["X-SiapStok-Signature"] = sign_payload(settings.webhook_secret, raw_bytes)

    status_code: int | None = None
    ok = False
    response_body = ""
    error_msg: str | None = None

    try:
        resp = await http.post(target_url, content=raw_bytes, headers=headers, timeout=10.0)
        status_code = resp.status_code
        response_body = resp.text[:500]
        ok = 200 <= status_code < 300
        if not ok:
            error_msg = f"HTTP {status_code}"
    except Exception as e:
        error_msg = f"{type(e).__name__}: {str(e)[:200]}"
        log.warning("Gagal kirim webhook PO %s ke %s: %s", po_id, target_url, error_msg)

    now = db.now_iso()
    with db.session(settings.database_path) as conn:
        conn.execute(
            """
            INSERT INTO webhook_events (po_id, target_url, payload_json, status_code, ok, response_body, error, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (po_id, target_url, raw_str, status_code, 1 if ok else 0, response_body, error_msg, now),
        )
        conn.execute(
            "UPDATE purchase_orders SET webhook_status = ? WHERE id = ?",
            ("sent" if ok else "failed", po_id),
        )

    return {
        "po_id": po_id,
        "target_url": target_url,
        "status_code": status_code,
        "ok": ok,
        "response_body": response_body,
        "error": error_msg,
        "created_at": now,
    }
