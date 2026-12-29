"""Aplikasi FastAPI utama SiapStok: API agen, pengaturan/verifikasi Groq, HITL, mock supplier, dan SPA."""
from __future__ import annotations

import sqlite3
from contextlib import asynccontextmanager
from pathlib import Path

import httpx
from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from . import db, seed
from .agent import approvals as apv_svc
from .agent import scope_guard
from .agent import webhook as webhook_svc
from .agent.approvals import ApprovalError
from .agent.runner import AgentRunner, RunnerError
from .config import Settings, get_settings
from .domain import anomalies, inventory, reconciliation, restock, sales
from .formatting import rp
from .llm import verifier as llm_verifier
from .llm.client import LLMClient
from .llm.model_manager import ModelManager
from .schemas import (
    ApproveBody,
    LLMConfigRequest,
    LLMVerifyRequest,
    RejectBody,
    RunCreate,
    StockCountUpdate,
)


def create_app(
    settings: Settings | None = None,
    transport: httpx.AsyncBaseTransport | None = None,
) -> FastAPI:
    init_cfg = settings or get_settings()

    # Inisialisasi skema & seed langsung saat create_app agar kompatibel dengan ASGITransport pada test
    db.init_schema(init_cfg.database_path)
    db.fail_interrupted_runs(init_cfg.database_path)
    seed.ensure_seeded(init_cfg)

    http_client = httpx.AsyncClient(transport=transport)
    model_mgr = ModelManager(init_cfg, http_client)
    llm_client = LLMClient(init_cfg, http_client, model_mgr)
    runner = AgentRunner(init_cfg, llm_client, http_client)

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        yield
        await http_client.aclose()

    app = FastAPI(
        title="SiapStok — Agen Tutup Buku & Restock UMKM",
        version="1.1.0",
        lifespan=lifespan,
    )
    app.state.settings = init_cfg
    app.state.http = http_client
    app.state.models = model_mgr
    app.state.llm = llm_client
    app.state.runner = runner
    app.state.llm_key_source = "env" if init_cfg.llm_enabled else "none"
    app.state.llm_last_verification = None

    app.add_middleware(
        CORSMiddleware,
        allow_origins=list(init_cfg.cors_origins),
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    def _cfg() -> Settings:
        return app.state.settings

    def _bdate() -> str:
        c = _cfg()
        with db.session(c.database_path) as conn:
            d = db.get_meta(conn, "business_date", "")
        return d or seed.effective_business_date(c)

    # ---------- Health & Status ----------
    @app.get("/api/health")
    async def api_health():
        """Pengecekan kesehatan: basis data terbaca, data awal terisi, dan mode agen."""
        c = _cfg()
        try:
            with db.session(c.database_path) as conn:
                integrity = conn.execute("PRAGMA quick_check").fetchone()[0]
                rows = {
                    name: conn.execute(f"SELECT COUNT(*) FROM {name}").fetchone()[0]
                    for name in ("menu", "ingredients", "suppliers", "transactions")
                }
        except sqlite3.Error as e:
            raise HTTPException(status_code=503, detail=f"Basis data tidak dapat dibaca: {e}")
        healthy = integrity == "ok" and all(rows.values())
        return {
            "status": "ok" if healthy else "perlu_dicek",
            "business_name": c.business_name,
            "business_date": _bdate(),
            "database": {"integrity": integrity, "rows": rows},
            "agent_mode": "llm" if c.llm_enabled else "rules",
        }

    @app.get("/api/status")
    async def api_status():
        c = _cfg()
        bdate = _bdate()
        with db.session(c.database_path) as conn:
            pending = conn.execute(
                "SELECT COUNT(*) FROM approvals WHERE status = 'pending'"
            ).fetchone()[0]
            closed = conn.execute(
                "SELECT closed_at FROM daily_closings WHERE substr(business_date, 1, 7) = ?", (bdate[:7],)
            ).fetchone()
        return {
            "business_name": c.business_name,
            "owner_name": c.owner_name,
            "business_date": bdate,
            "llm_enabled": c.llm_enabled,
            "mode": "llm" if c.llm_enabled else "rules",
            "key_masked": llm_verifier.mask_api_key(c.groq_api_key),
            "key_source": app.state.llm_key_source,
            "model_pin": c.model_pin,
            "model_preference": list(c.model_preference),
            "last_verification": app.state.llm_last_verification,
            "pending_approvals": int(pending),
            "running_run_id": runner.has_active_run(),
            "daily_closed": bool(closed),
            "daily_closed_at": closed["closed_at"] if closed else None,
            "webhook_mode": "external" if c.supplier_webhook_url else "mock_local",
            "webhook_target": webhook_svc.resolve_target_url(c),
        }

    # ---------- Pengaturan & Verifikasi API Groq + Guardrails Info ----------
    @app.get("/api/llm/status")
    async def api_llm_status():
        c = _cfg()
        return {
            "llm_enabled": c.llm_enabled,
            "mode": "llm" if c.llm_enabled else "rules",
            "key_masked": llm_verifier.mask_api_key(c.groq_api_key),
            "key_source": app.state.llm_key_source,
            "groq_base_url": c.groq_base_url,
            "model_pin": c.model_pin,
            "model_preference": list(c.model_preference),
            "last_verification": app.state.llm_last_verification,
        }

    @app.post("/api/llm/verify")
    async def api_llm_verify(body: LLMVerifyRequest | None = None):
        c = _cfg()
        b = body or LLMVerifyRequest()
        using_current = b.api_key is None or not b.api_key.strip()
        key_to_test = c.groq_api_key if using_current else b.api_key.strip()
        pin_to_test = c.model_pin if b.model_pin is None else b.model_pin.strip()

        result = await llm_verifier.verify_groq_connection(
            http_client,
            c,
            api_key_override=key_to_test,
            model_pin_override=pin_to_test,
        )
        if using_current and c.llm_enabled:
            app.state.llm_last_verification = result
        return result

    @app.post("/api/llm/config")
    async def api_llm_save_config(body: LLMConfigRequest):
        if runner.has_active_run():
            raise HTTPException(
                status_code=409,
                detail="Tidak dapat mengubah kunci API saat agen sedang menjalankan perintah.",
            )
        c = _cfg()
        clean_key = body.api_key.strip()
        clean_pin = body.model_pin.strip()

        fmt_err = llm_verifier.validate_key_format(clean_key)
        if fmt_err:
            raise HTTPException(status_code=400, detail=fmt_err)

        verification = None
        if body.verify_first:
            verification = await llm_verifier.verify_groq_connection(
                http_client,
                c,
                api_key_override=clean_key,
                model_pin_override=clean_pin,
            )
            if not verification.get("ok"):
                raise HTTPException(
                    status_code=400,
                    detail=verification.get("message") or "Verifikasi koneksi ke Groq gagal.",
                )

        source = "env" if body.persist_env else "runtime"
        updated = llm_verifier.apply_runtime_llm_settings(
            app.state,
            api_key=clean_key,
            model_pin=clean_pin,
            source=source,
            verification=verification,
        )
        if body.persist_env:
            llm_verifier.write_key_to_dotenv(updated.env_path, clean_key, clean_pin)

        return {
            "status": "saved",
            "llm_enabled": updated.llm_enabled,
            "mode": "llm" if updated.llm_enabled else "rules",
            "key_masked": llm_verifier.mask_api_key(updated.groq_api_key),
            "key_source": app.state.llm_key_source,
            "model_pin": updated.model_pin,
            "persisted_to_env": body.persist_env,
            "verification": verification,
        }

    @app.delete("/api/llm/config")
    async def api_llm_clear_config(clear_env: bool = Query(default=True)):
        if runner.has_active_run():
            raise HTTPException(
                status_code=409,
                detail="Tidak dapat menghapus kunci API saat agen sedang menjalankan perintah.",
            )
        c = _cfg()
        updated = llm_verifier.apply_runtime_llm_settings(
            app.state,
            api_key="",
            model_pin="",
            source="none",
            verification=None,
        )
        if clear_env and c.env_path.is_file():
            llm_verifier.write_key_to_dotenv(c.env_path, "", "")
        return {
            "status": "cleared",
            "llm_enabled": updated.llm_enabled,
            "mode": "rules",
            "key_masked": "",
            "key_source": "none",
        }

    @app.get("/api/guardrails")
    async def api_guardrails():
        c = _cfg()
        return {
            "rules": scope_guard.GUARDRAIL_RULES_DOC,
            "limits": {
                "max_command_chars": 300,
                "max_turns": c.agent_max_turns,
                "max_runs_per_hour": c.max_runs_per_hour,
                "forecast_horizon_days": [1, 7],
                "safety_pct_range": [0, 100],
                "temperature": 0.1,
            },
        }

    @app.get("/api/dashboard")
    async def api_dashboard():
        c = _cfg()
        bdate = _bdate()
        with db.session(c.database_path) as conn:
            s = sales.get_sales_summary(conn, bdate)
            a = anomalies.detect_anomalies(conn, bdate)
            r = reconciliation.reconcile_stock(conn, bdate)
            inv = inventory.check_inventory(conn)
            fc = restock.forecast_demand(conn, bdate, days=1)
            pending_count = conn.execute(
                "SELECT COUNT(*) FROM approvals WHERE status = 'pending'"
            ).fetchone()[0]
            po_count = conn.execute("SELECT COUNT(*) FROM purchase_orders").fetchone()[0]
            inbox_count = conn.execute("SELECT COUNT(*) FROM supplier_inbox").fetchone()[0]
            closing = conn.execute(
                "SELECT business_date, closed_at, note FROM daily_closings WHERE substr(business_date, 1, 7) = ?",
                (bdate[:7],),
            ).fetchone()
            latest_run = conn.execute(
                "SELECT id, command, status, mode, model, summary, created_at FROM agent_runs ORDER BY created_at DESC LIMIT 1"
            ).fetchone()

        return {
            "business_name": c.business_name,
            "owner_name": c.owner_name,
            "business_date": bdate,
            "sales": s,
            "anomalies": {
                "jumlah_anomali": a["jumlah_anomali"],
                "ringkasan_tingkat": a["ringkasan_tingkat"],
                "preview": a["daftar"][:5],
            },
            "reconciliation": {
                "ada_hitung_stok": r["ada_hitung_stok"],
                "jumlah_selisih": r["jumlah_selisih"],
                "issues": [it for it in r["items"] if it["status"] == "selisih"],
                "catatan": r["catatan"],
            },
            "inventory": inv,
            "forecast": fc,
            "counts": {
                "pending_approvals": int(pending_count),
                "purchase_orders": int(po_count),
                "supplier_inbox": int(inbox_count),
            },
            "daily_closing": dict(closing) if closing else None,
            "latest_run": dict(latest_run) if latest_run else None,
        }

    # ---------- Agent Runs ----------
    @app.post("/api/runs")
    async def api_create_run(body: RunCreate, wait: bool = Query(default=False)):
        try:
            run = await runner.start(body.command)
            if wait:
                run = await runner.wait(run["id"])
            return run
        except RunnerError as e:
            raise HTTPException(status_code=e.status_code, detail=e.message)

    @app.get("/api/runs")
    async def api_list_runs(limit: int = Query(default=20, ge=1, le=100)):
        return {"runs": runner.list_runs(limit=limit)}

    @app.get("/api/runs/{run_id}")
    async def api_get_run(run_id: str):
        try:
            return runner.get_run(run_id)
        except RunnerError as e:
            raise HTTPException(status_code=e.status_code, detail=e.message)

    # ---------- Approvals (HITL) ----------
    @app.get("/api/approvals")
    async def api_list_approvals(
        status: str | None = Query(default=None),
        run_id: str | None = Query(default=None),
    ):
        return {"approvals": apv_svc.list_approvals(_cfg().database_path, status=status, run_id=run_id)}

    @app.post("/api/approvals/{approval_id}/approve")
    async def api_approve(approval_id: str, body: ApproveBody | None = None):
        b = body or ApproveBody()
        try:
            return await apv_svc.approve(
                _cfg(), http_client, approval_id, edited_payload=b.payload, note=b.note
            )
        except ApprovalError as e:
            raise HTTPException(status_code=e.status_code, detail=e.message)

    @app.post("/api/approvals/{approval_id}/reject")
    async def api_reject(approval_id: str, body: RejectBody):
        try:
            return apv_svc.reject(_cfg(), approval_id, reason=body.reason)
        except ApprovalError as e:
            raise HTTPException(status_code=e.status_code, detail=e.message)

    # ---------- Data Operasional ----------
    @app.get("/api/transactions")
    async def api_transactions(
        date: str | None = Query(default=None),
        limit: int = Query(default=200, ge=1, le=500),
    ):
        target = date or _bdate()
        with db.session(_cfg().database_path) as conn:
            rows = conn.execute(
                """
                SELECT t.*, m.price AS normal_price
                FROM transactions t
                JOIN menu m ON m.id = t.menu_id
                WHERE t.date = ?
                ORDER BY t.time DESC, t.id DESC
                LIMIT ?
                """,
                (target, limit),
            ).fetchall()
            anom = anomalies.detect_anomalies(conn, target)
            dates = [
                r["date"]
                for r in conn.execute(
                    "SELECT DISTINCT date FROM transactions ORDER BY date DESC LIMIT 14"
                ).fetchall()
            ]
        anom_by_tx: dict[str, list[dict]] = {}
        for a in anom["daftar"]:
            anom_by_tx.setdefault(a["transaction_id"], []).append(a)
        return {
            "date": target,
            "available_dates": dates,
            "anomalies_count": anom["jumlah_anomali"],
            "transactions": [
                {
                    "id": r["id"],
                    "date": r["date"],
                    "time": r["time"],
                    "menu_id": r["menu_id"],
                    "product": r["product"],
                    "qty": int(r["qty"]),
                    "amount": int(r["amount"]) if r["amount"] is not None else None,
                    "amount_teks": rp(int(r["amount"])) if r["amount"] is not None else "Kosong",
                    "normal_total": int(r["qty"]) * int(r["normal_price"]),
                    "payment_method": r["payment_method"],
                    "channel": r["channel"],
                    "note": r["note"],
                    "anomalies": anom_by_tx.get(r["id"], []),
                }
                for r in rows
            ],
        }

    @app.get("/api/inventory")
    async def api_inventory():
        bdate = _bdate()
        with db.session(_cfg().database_path) as conn:
            inv = inventory.check_inventory(conn)
            recon = reconciliation.reconcile_stock(conn, bdate)
            suppliers = [
                dict(r)
                for r in conn.execute("SELECT * FROM suppliers ORDER BY id").fetchall()
            ]
        return {
            "business_date": bdate,
            "inventory": inv,
            "reconciliation": recon,
            "suppliers": suppliers,
        }

    @app.patch("/api/stock-counts/{target_date}/{ingredient_id}")
    async def api_update_stock_count(
        target_date: str, ingredient_id: str, body: StockCountUpdate
    ):
        now = db.now_iso()
        bdate = _bdate()
        with db.session(_cfg().database_path) as conn:
            ing = conn.execute(
                "SELECT id FROM ingredients WHERE id = ?", (ingredient_id,)
            ).fetchone()
            if not ing:
                raise HTTPException(status_code=404, detail=f"Bahan {ingredient_id} tidak ditemukan.")
            existing = conn.execute(
                "SELECT opening FROM stock_counts WHERE date = ? AND ingredient_id = ?",
                (target_date, ingredient_id),
            ).fetchone()
            if existing:
                conn.execute(
                    "UPDATE stock_counts SET closing = ?, updated_at = ? WHERE date = ? AND ingredient_id = ?",
                    (body.closing, now, target_date, ingredient_id),
                )
            else:
                conn.execute(
                    "INSERT INTO stock_counts (date, ingredient_id, opening, closing, updated_at) VALUES (?, ?, ?, ?, ?)",
                    (target_date, ingredient_id, body.closing, body.closing, now),
                )
            if target_date == bdate:
                conn.execute(
                    "UPDATE ingredients SET stock = ? WHERE id = ?",
                    (body.closing, ingredient_id),
                )
            recon = reconciliation.reconcile_stock(conn, target_date)
            inv = inventory.check_inventory(conn)
        return {
            "updated": {"date": target_date, "ingredient_id": ingredient_id, "closing": body.closing},
            "reconciliation": recon,
            "inventory": inv,
        }

    # ---------- Purchase Orders & Webhook ----------
    @app.get("/api/purchase-orders")
    async def api_purchase_orders():
        with db.session(_cfg().database_path) as conn:
            rows = conn.execute(
                "SELECT * FROM purchase_orders ORDER BY created_at DESC, id DESC"
            ).fetchall()
        return {
            "purchase_orders": [
                {
                    "id": r["id"],
                    "approval_id": r["approval_id"],
                    "run_id": r["run_id"],
                    "supplier_id": r["supplier_id"],
                    "supplier_name": r["supplier_name"],
                    "business_date": r["business_date"],
                    "items": db.from_json(r["items_json"], []),
                    "total_amount": int(r["total_amount"]),
                    "total_amount_teks": rp(int(r["total_amount"])),
                    "note": r["note"],
                    "status": r["status"],
                    "webhook_status": r["webhook_status"],
                    "created_at": r["created_at"],
                }
                for r in rows
            ]
        }

    @app.post("/api/purchase-orders/{po_id}/resend")
    async def api_resend_po(po_id: str):
        try:
            return await apv_svc.resend_po(_cfg(), http_client, po_id)
        except ApprovalError as e:
            raise HTTPException(status_code=e.status_code, detail=e.message)

    @app.get("/api/webhook-events")
    async def api_webhook_events(limit: int = Query(default=50, ge=1, le=200)):
        with db.session(_cfg().database_path) as conn:
            rows = conn.execute(
                "SELECT * FROM webhook_events ORDER BY id DESC LIMIT ?", (limit,)
            ).fetchall()
        return {
            "events": [
                {
                    "id": r["id"],
                    "po_id": r["po_id"],
                    "target_url": r["target_url"],
                    "payload": db.from_json(r["payload_json"], {}),
                    "status_code": r["status_code"],
                    "ok": bool(r["ok"]),
                    "response_body": r["response_body"],
                    "error": r["error"],
                    "created_at": r["created_at"],
                }
                for r in rows
            ]
        }

    # ---------- Mock Supplier Webhook Receiver ----------
    @app.post("/api/mock-supplier/webhook")
    async def api_mock_supplier_webhook(request: Request):
        c = _cfg()
        raw = await request.body()
        sig_header = request.headers.get("X-SiapStok-Signature")
        sig_valid = webhook_svc.verify_signature(c.webhook_secret, raw, sig_header)
        payload = db.from_json(raw.decode("utf-8", errors="replace"), {})
        if not isinstance(payload, dict):
            payload = {"raw": raw.decode("utf-8", errors="replace")}
        now = db.now_iso()
        with db.session(c.database_path) as conn:
            conn.execute(
                """
                INSERT INTO supplier_inbox (po_id, supplier_id, supplier_name, signature_valid, payload_json, received_at)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (
                    payload.get("po_id"),
                    payload.get("supplier_id"),
                    payload.get("supplier_name"),
                    None if sig_valid is None else (1 if sig_valid else 0),
                    db.to_json(payload),
                    now,
                ),
            )
        return {
            "received": True,
            "po_id": payload.get("po_id"),
            "supplier_id": payload.get("supplier_id"),
            "signature_valid": sig_valid,
            "received_at": now,
        }

    @app.get("/api/mock-supplier/inbox")
    async def api_mock_supplier_inbox(limit: int = Query(default=50, ge=1, le=200)):
        with db.session(_cfg().database_path) as conn:
            rows = conn.execute(
                "SELECT * FROM supplier_inbox ORDER BY id DESC LIMIT ?", (limit,)
            ).fetchall()
        return {
            "inbox": [
                {
                    "id": r["id"],
                    "po_id": r["po_id"],
                    "supplier_id": r["supplier_id"],
                    "supplier_name": r["supplier_name"],
                    "signature_valid": None if r["signature_valid"] is None else bool(r["signature_valid"]),
                    "payload": db.from_json(r["payload_json"], {}),
                    "received_at": r["received_at"],
                }
                for r in rows
            ]
        }

    # ---------- Reset Demo ----------
    @app.post("/api/demo/reset")
    async def api_demo_reset():
        active = runner.has_active_run()
        if active:
            raise HTTPException(
                status_code=409,
                detail=f"Tidak dapat mereset saat agen sedang berjalan ({active}).",
            )
        c = _cfg()
        target = seed.effective_business_date(c)
        stats = seed.seed(c.database_path, target)
        return {"status": "reset_ok", **stats}

    # ---------- Static Frontend SPA ----------
    dist_dir = Path(init_cfg.frontend_dist)
    index_file = dist_dir / "index.html"
    if index_file.is_file():
        assets_dir = dist_dir / "assets"
        if assets_dir.is_dir():
            app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="assets")

        resolved_dist = dist_dir.resolve()

        @app.get("/{full_path:path}")
        async def spa_fallback(full_path: str):
            if full_path.startswith("api/") or full_path == "api":
                raise HTTPException(status_code=404, detail="Endpoint API tidak ditemukan.")
            if full_path:
                candidate = (resolved_dist / full_path).resolve()
                if str(candidate).startswith(str(resolved_dist)) and candidate.is_file():
                    return FileResponse(str(candidate))
            return FileResponse(str(index_file))

    return app


app = create_app()
