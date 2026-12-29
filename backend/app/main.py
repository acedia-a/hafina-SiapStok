"""Aplikasi FastAPI utama SiapStok: API agen, pengaturan Groq, HITL, dan mock supplier."""
from __future__ import annotations

import math
import secrets
from contextlib import asynccontextmanager

import httpx
from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from . import db, seed
from .agent import approvals as apv_svc
from .agent import scope_guard
from .agent import webhook as webhook_svc
from .agent.approvals import ApprovalError
from .agent.runner import AgentRunner, RunnerError
from .config import Settings, get_settings
from .domain import closing as closing_svc
from .domain import anomalies, inventory, reconciliation, restock, sales
from .formatting import rp
from .llm import verifier as llm_verifier
from .llm.client import LLMClient
from .llm.model_manager import ModelManager
from .schemas import (
    ApproveBody,
    IngredientDeductBody,
    IngredientRestockBody,
    LLMConfigRequest,
    LLMVerifyRequest,
    MenuCreateBody,
    ProductProductionBody,
    RejectBody,
    RunCreate,
    StockCountUpdate,
)


def create_app(
    settings: Settings | None = None,
    transport: httpx.AsyncBaseTransport | None = None,
) -> FastAPI:
    init_cfg = settings or get_settings()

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
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.middleware("http")
    async def require_internal_token(request: Request, call_next):
        """Hanya gateway Node yang boleh memanggil API ini bila INTERNAL_API_TOKEN dipasang."""
        token = init_cfg.internal_api_token
        open_paths = {"/api/health", "/api/mock-supplier/webhook"}
        if token and request.url.path not in open_paths:
            if not secrets.compare_digest(request.headers.get("X-Internal-Token", ""), token):
                return JSONResponse({"detail": "Akses ditolak."}, status_code=401)
        return await call_next(request)

    def _cfg() -> Settings:
        return app.state.settings

    def _bdate() -> str:
        return seed.current_business_date(_cfg())

    def _require_llm_config_open() -> None:
        if _cfg().llm_config_locked:
            raise HTTPException(status_code=403, detail="Kunci API dikelola oleh pengelola server dan tidak dapat diubah dari aplikasi.")

    # ---------- Health & Status ----------
    @app.get("/api/health")
    async def api_health():
        c = _cfg()
        return {
            "status": "ok",
            "business_name": c.business_name,
            "business_date": _bdate(),
        }

    @app.get("/api/clock")
    async def api_clock():
        """Tanggal bisnis dan penanda dataset; dipakai gateway supaya semua halaman memakai tanggal yang sama."""
        bdate = _bdate()
        with db.session(_cfg().database_path) as conn:
            dataset_id = db.get_meta(conn, "dataset_id", "")
        return {"business_date": bdate, "demo": _cfg().demo_mode, "dataset_id": dataset_id}

    @app.get("/api/status")
    async def api_status():
        c = _cfg()
        bdate = _bdate()
        with db.session(c.database_path) as conn:
            pending = conn.execute(
                "SELECT COUNT(*) FROM approvals WHERE status = 'pending'"
            ).fetchone()[0]
            closed = conn.execute(
                "SELECT closed_at FROM daily_closings WHERE substr(business_date, 1, 7) = ? ORDER BY closed_at DESC LIMIT 1",
                (closing_svc.active_status_month(bdate),),
            ).fetchone()
        return {
            "business_name": c.business_name,
            "owner_name": c.owner_name,
            "business_date": bdate,
            "llm_enabled": c.llm_enabled,
            "mode": "llm" if c.llm_enabled else "rules",
            "key_masked": llm_verifier.mask_api_key(c.groq_api_key),
            "key_source": app.state.llm_key_source,
            "llm_config_locked": c.llm_config_locked,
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
        if not using_current:
            _require_llm_config_open()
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
        _require_llm_config_open()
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
        _require_llm_config_open()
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
                "SELECT business_date, closed_at, note FROM daily_closings WHERE substr(business_date, 1, 7) = ? ORDER BY closed_at DESC LIMIT 1",
                (closing_svc.active_status_month(bdate),),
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

    @app.get("/api/forecast")
    def api_forecast(days: int = Query(default=30, ge=1, le=30)):
        """Prediksi Random Forest untuk halaman Ringkasan (sampai 30 hari)."""
        bdate = _bdate()
        with db.session(_cfg().database_path) as conn:
            result = restock.forecast_demand(conn, bdate, days=days, max_days=30)
        if "error" in result:
            raise HTTPException(status_code=422, detail=result["error"])
        return result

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
                    "cash_received": int(r["cash_received"]) if r["cash_received"] is not None else None,
                    "change_amount": int(r["change_amount"]) if r["change_amount"] is not None else None,
                    "anomalies": anom_by_tx.get(r["id"], []),
                }
                for r in rows
            ],
        }

    @app.get("/api/transactions/export")
    def api_export_orders():
        """Riwayat penjualan dalam bentuk pesanan kasir, untuk mengisi gateway saat data awal dibuat."""
        with db.session(_cfg().database_path) as conn:
            rows = conn.execute(
                """
                SELECT t.*, m.price AS normal_price FROM transactions t
                JOIN menu m ON m.id = t.menu_id ORDER BY t.date, t.time, t.id
                """
            ).fetchall()
        labels = {"tunai": "Tunai", "transfer": "Transfer Bank"}
        orders: dict[str, dict] = {}
        raw_cash_by_order: dict[str, int | None] = {}
        for r in rows:
            oid = r["order_id"] or r["id"]
            order = orders.setdefault(
                oid,
                {
                    "id": oid,
                    "date": r["date"],
                    "time": r["time"],
                    "items": [],
                    "total": 0,
                    "paymentMethod": labels.get(r["payment_method"], "QRIS"),
                },
            )
            order["items"].append({"name": r["product"], "qty": int(r["qty"]), "price": int(r["normal_price"])})
            if oid not in raw_cash_by_order or raw_cash_by_order[oid] is None:
                raw_cash_by_order[oid] = int(r["cash_received"]) if r["cash_received"] is not None else None
            if r["amount"] is None:
                order["amountMissing"] = True
            else:
                order["total"] += int(r["amount"])
        for oid, order in orders.items():
            if order["paymentMethod"] == "Tunai":
                total = int(order["total"])
                raw_cash = raw_cash_by_order.get(oid)
                cash_received = raw_cash if raw_cash is not None else total
                cash_received = max(total, cash_received)
                order["cashReceived"] = cash_received
                order["change"] = max(0, cash_received - total)
            else:
                order["cashReceived"] = 0
                order["change"] = 0
        return {"orders": list(orders.values())}

    @app.post("/api/transactions")
    async def api_ingest_pos_transaction(request: Request):
        """Terima transaksi real-time dari Web Kasir (port 3001) ke SQLite SiapStok."""
        body = await request.json()
        tx_id = str(body.get("id") or "").strip()
        tx_date = str(body.get("date") or _bdate()).strip()
        tx_time = str(body.get("time") or "00:00").strip().replace(".", ":")
        items = body.get("items") or []
        if not tx_id or not isinstance(items, list) or not items:
            raise HTTPException(status_code=400, detail="Data transaksi tidak valid.")

        pay_raw = str(body.get("paymentMethod") or "tunai").strip().lower()
        if pay_raw == "tunai":
            payment_method = "tunai"
        elif "transfer" in pay_raw:
            payment_method = "transfer"
        else:
            payment_method = "qris"

        employee_name = str(body.get("employee") or "Kasir").strip()
        promo_note = str(body.get("promoNote") or "").strip()
        note = f"Kasir: {employee_name} · Promo: {promo_note}" if promo_note else f"Kasir: {employee_name}"
        now = db.now_iso()

        order_total = 0
        for it in items:
            if not str(it.get("name") or "").strip():
                continue
            item_qty = max(1, int(it.get("qty") or 1))
            item_price = int(round(float(it.get("price") or 0)))
            if it.get("amount") is not None:
                order_total += max(0, int(round(float(it["amount"]))))
            else:
                order_total += item_qty * item_price

        if payment_method == "tunai":
            raw_cash = body.get("cashReceived")
            try:
                parsed_cash = int(round(float(raw_cash))) if raw_cash is not None else order_total
            except (TypeError, ValueError):
                parsed_cash = order_total
            order_cash_received: int | None = max(order_total, parsed_cash)
            order_change_amount: int | None = max(0, order_cash_received - order_total)
        else:
            order_cash_received = None
            order_change_amount = None

        deduct_ingredients = bool(body.get("deductIngredients", True))
        deduct_flag = 1 if deduct_ingredients else 0

        with db.session(_cfg().database_path) as conn:
            menus = conn.execute("SELECT id, name, price FROM menu").fetchall()
            menu_by_name = {str(m["name"]).strip().lower(): m for m in menus}

            inserted = 0
            for idx, it in enumerate(items, start=1):
                prod_name = str(it.get("name") or "").strip()
                qty = max(1, int(it.get("qty") or 1))
                price = int(round(float(it.get("price") or 0)))
                if not prod_name:
                    continue

                m_row = menu_by_name.get(prod_name.lower())
                if m_row:
                    menu_id = m_row["id"]
                    canonical_name = m_row["name"]
                else:
                    slug = "".join(ch for ch in prod_name.upper() if ch.isalnum())[:12] or "ITEM"
                    menu_id = f"MPOS-{slug}"
                    canonical_name = prod_name
                    conn.execute(
                        "INSERT OR IGNORE INTO menu (id, name, price, category, active) VALUES (?, ?, ?, 'pos', 1)",
                        (menu_id, canonical_name, price),
                    )

                row_id = tx_id if len(items) == 1 else f"{tx_id}-{idx}"
                already_exists = conn.execute(
                    "SELECT 1 FROM transactions WHERE id = ?", (row_id,)
                ).fetchone()
                if it.get("amount") is not None:
                    amount = max(0, int(round(float(it["amount"]))))
                else:
                    amount = qty * price
                conn.execute(
                    """
                    INSERT OR REPLACE INTO transactions
                        (id, date, time, menu_id, product, qty, amount, payment_method, channel, note, order_id, cash_received, change_amount, ingredients_deducted)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'kios', ?, ?, ?, ?, ?)
                    """,
                    (row_id, tx_date, tx_time, menu_id, canonical_name, qty, amount, payment_method, note, tx_id, order_cash_received, order_change_amount, deduct_flag),
                )
                inserted += 1

                if not already_exists and deduct_ingredients:
                    rec_rows = conn.execute(
                        "SELECT ingredient_id, qty_per_portion FROM recipes WHERE menu_id = ?",
                        (menu_id,),
                    ).fetchall()
                    for rec in rec_rows:
                        used = qty * float(rec["qty_per_portion"])
                        conn.execute(
                            "UPDATE ingredients SET stock = MAX(0, ROUND(stock - ?, 2)) WHERE id = ?",
                            (used, rec["ingredient_id"]),
                        )
                        conn.execute(
                            "UPDATE stock_counts SET closing = MAX(0, ROUND(closing - ?, 2)), updated_at = ? "
                            "WHERE date = ? AND ingredient_id = ?",
                            (used, now, tx_date, rec["ingredient_id"]),
                        )

        return {"status": "synced", "id": tx_id, "items_synced": inserted}

    @app.delete("/api/transactions/{tx_id}")
    async def api_delete_pos_transaction(tx_id: str):
        """Hapus pesanan yang penghapusannya disetujui Pemilik dan kembalikan bahan yang terpotong hari itu."""
        bdate = _bdate()
        now = db.now_iso()
        with db.session(_cfg().database_path) as conn:
            rows = conn.execute(
                "SELECT id, date, menu_id, qty, COALESCE(ingredients_deducted, 1) AS ingredients_deducted FROM transactions WHERE order_id = ? OR (order_id IS NULL AND id = ?)",
                (tx_id, tx_id),
            ).fetchall()
            for r in rows:
                if r["date"] == bdate and int(r["ingredients_deducted"]) == 1:
                    for rec in conn.execute(
                        "SELECT ingredient_id, qty_per_portion FROM recipes WHERE menu_id = ?", (r["menu_id"],)
                    ).fetchall():
                        used = int(r["qty"]) * float(rec["qty_per_portion"])
                        conn.execute(
                            "UPDATE ingredients SET stock = ROUND(stock + ?, 2) WHERE id = ?",
                            (used, rec["ingredient_id"]),
                        )
                        conn.execute(
                            "UPDATE stock_counts SET closing = ROUND(closing + ?, 2), updated_at = ? "
                            "WHERE date = ? AND ingredient_id = ?",
                            (used, now, bdate, rec["ingredient_id"]),
                        )
                conn.execute("DELETE FROM transactions WHERE id = ?", (r["id"],))
        return {"status": "deleted", "id": tx_id, "deleted_rows": len(rows)}

    @app.get("/api/inventory")
    async def api_inventory():
        bdate = _bdate()
        with db.session(_cfg().database_path) as conn:
            inv = inventory.check_inventory(conn)
            recon = reconciliation.reconcile_stock(conn, bdate)
            caps = inventory.compute_menu_capacities(conn)
            suppliers = [
                dict(r)
                for r in conn.execute("SELECT * FROM suppliers ORDER BY id").fetchall()
            ]
        return {
            "business_date": bdate,
            "inventory": inv,
            "reconciliation": recon,
            "menu_capacities": caps,
            "suppliers": suppliers,
        }

    @app.post("/api/ingredients/{ingredient_id}/restock")
    async def api_restock_ingredient(ingredient_id: str, body: IngredientRestockBody):
        now = db.now_iso()
        bdate = _bdate()
        with db.session(_cfg().database_path) as conn:
            ing = conn.execute(
                "SELECT id, name, unit, stock FROM ingredients WHERE id = ?", (ingredient_id,)
            ).fetchone()
            if not ing:
                raise HTTPException(status_code=404, detail=f"Bahan {ingredient_id} tidak ditemukan.")
            before_caps = {m["menu_id"]: m for m in inventory.compute_menu_capacities(conn)}
            add_qty = round(float(body.add_qty), 2)
            conn.execute(
                "UPDATE ingredients SET stock = ROUND(stock + ?, 2) WHERE id = ?",
                (add_qty, ingredient_id),
            )
            existing = conn.execute(
                "SELECT opening, closing FROM stock_counts WHERE date = ? AND ingredient_id = ?",
                (bdate, ingredient_id),
            ).fetchone()
            if existing:
                conn.execute(
                    "UPDATE stock_counts SET opening = ROUND(opening + ?, 2), closing = ROUND(closing + ?, 2), "
                    "updated_at = ? WHERE date = ? AND ingredient_id = ?",
                    (add_qty, add_qty, now, bdate, ingredient_id),
                )
            else:
                new_stock = round(float(ing["stock"]) + add_qty, 2)
                conn.execute(
                    "INSERT INTO stock_counts (date, ingredient_id, opening, closing, updated_at) "
                    "VALUES (?, ?, ?, ?, ?)",
                    (bdate, ingredient_id, new_stock, new_stock, now),
                )
            updated_ing = conn.execute(
                "SELECT id, name, unit, stock, min_stock, pack_size, unit_price, supplier_id "
                "FROM ingredients WHERE id = ?",
                (ingredient_id,),
            ).fetchone()
            after_caps = inventory.compute_menu_capacities(conn)
            affected_menus: list[dict] = []
            for m in after_caps:
                before_p = int(before_caps.get(m["menu_id"], {}).get("max_portions", 0))
                after_p = int(m["max_portions"])
                uses_ing = any(r["ingredient_id"] == ingredient_id for r in m["recipe"])
                if after_p > before_p or uses_ing:
                    affected_menus.append({
                        "menu_id": m["menu_id"],
                        "nama": m["nama"],
                        "before_portions": before_p,
                        "after_portions": after_p,
                        "added_portions": max(0, after_p - before_p),
                    })
            inv = inventory.check_inventory(conn)
        return {
            "ingredient": {
                "ingredient_id": updated_ing["id"],
                "nama": updated_ing["name"],
                "satuan": updated_ing["unit"],
                "stok_saat_ini": round(float(updated_ing["stock"]), 2),
                "stok_minimum": round(float(updated_ing["min_stock"]), 2),
                "ukuran_kemasan": float(updated_ing["pack_size"]),
            },
            "added_qty": add_qty,
            "inventory": inv,
            "menu_capacities": after_caps,
            "affected_menus": affected_menus,
        }

    @app.post("/api/production")
    async def api_record_production(body: ProductProductionBody):
        """Catat pembuatan stok produk baru (validasi kecukupan & kurangi bahan baku sesuai resep)."""
        now = db.now_iso()
        bdate = _bdate()
        prod_name = body.product_name.strip()
        with db.session(_cfg().database_path) as conn:
            m_row = conn.execute(
                "SELECT id, name FROM menu WHERE LOWER(name) = LOWER(?) LIMIT 1",
                (prod_name,),
            ).fetchone()
            if not m_row:
                return {
                    "has_recipe": False,
                    "produced_qty": body.qty,
                    "ingredients_used": [],
                    "inventory": inventory.check_inventory(conn),
                    "menu_capacities": inventory.compute_menu_capacities(conn),
                }
            rec_rows = conn.execute(
                """
                SELECT r.ingredient_id, r.qty_per_portion, i.name, i.unit, i.stock
                FROM recipes r
                JOIN ingredients i ON i.id = r.ingredient_id
                WHERE r.menu_id = ?
                ORDER BY r.ingredient_id
                """,
                (m_row["id"],),
            ).fetchall()
            if not rec_rows:
                return {
                    "has_recipe": False,
                    "menu_id": m_row["id"],
                    "nama": m_row["name"],
                    "produced_qty": body.qty,
                    "ingredients_used": [],
                    "inventory": inventory.check_inventory(conn),
                    "menu_capacities": inventory.compute_menu_capacities(conn),
                }

            ingredients_used: list[dict] = []
            shortages: list[str] = []
            max_possible: int | None = None
            for r in rec_rows:
                per = float(r["qty_per_portion"])
                avail = max(0.0, float(r["stock"]))
                if per <= 0:
                    continue
                needed = round(body.qty * per, 4)
                possible = max(0, math.floor((avail + 1e-9) / per))
                if max_possible is None or possible < max_possible:
                    max_possible = possible
                if avail + 1e-9 < needed:
                    kurang = round(needed - avail, 2)
                    shortages.append(f"{r['name']} (kurang {kurang} {r['unit']})")
            if shortages:
                max_txt = max_possible if max_possible is not None else 0
                raise HTTPException(
                    status_code=409,
                    detail=(
                        f"Bahan baku tidak cukup untuk menambah +{body.qty} {m_row['name']}. "
                        f"Maksimal tambah saat ini: +{max_txt}. Kekurangan: {', '.join(shortages[:3])}."
                    ),
                )
            for r in rec_rows:
                used = round(body.qty * float(r["qty_per_portion"]), 4)
                conn.execute(
                    "UPDATE ingredients SET stock = MAX(0, ROUND(stock - ?, 2)) WHERE id = ?",
                    (used, r["ingredient_id"]),
                )
                existing_sc = conn.execute(
                    "SELECT opening, closing FROM stock_counts WHERE date = ? AND ingredient_id = ?",
                    (bdate, r["ingredient_id"]),
                ).fetchone()
                if existing_sc:
                    conn.execute(
                        "UPDATE stock_counts SET closing = MAX(0, ROUND(closing - ?, 2)), updated_at = ? "
                        "WHERE date = ? AND ingredient_id = ?",
                        (used, now, bdate, r["ingredient_id"]),
                    )
                else:
                    avail = float(r["stock"])
                    new_closing = max(0.0, round(avail - used, 2))
                    conn.execute(
                        "INSERT INTO stock_counts (date, ingredient_id, opening, closing, updated_at) "
                        "VALUES (?, ?, ?, ?, ?)",
                        (bdate, r["ingredient_id"], avail, new_closing, now),
                    )
                ingredients_used.append({
                    "ingredient_id": r["ingredient_id"],
                    "nama": r["name"],
                    "qty": round(used, 2),
                    "satuan": r["unit"],
                })

            conn.execute(
                """
                INSERT INTO production_logs (date, menu_id, product, qty, ingredients_used_json, note, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (bdate, m_row["id"], m_row["name"], body.qty, db.to_json(ingredients_used), body.note, now),
            )
            inv = inventory.check_inventory(conn)
            caps = inventory.compute_menu_capacities(conn)
        return {
            "has_recipe": True,
            "menu_id": m_row["id"],
            "nama": m_row["name"],
            "produced_qty": body.qty,
            "ingredients_used": ingredients_used,
            "inventory": inv,
            "menu_capacities": caps,
        }

    @app.post("/api/ingredients/{ingredient_id}/deduct")
    async def api_deduct_ingredient(ingredient_id: str, body: IngredientDeductBody):
        """Catat pengurangan bahan baku karena rusak, basi, atau kecelakaan kerja."""
        now = db.now_iso()
        bdate = _bdate()
        qty = round(float(body.qty), 2)
        reason = body.reason.strip() or "Bahan rusak / kecelakaan kerja"
        with db.session(_cfg().database_path) as conn:
            ing = conn.execute(
                "SELECT id, name, unit, stock FROM ingredients WHERE id = ?",
                (ingredient_id,),
            ).fetchone()
            if not ing:
                raise HTTPException(status_code=404, detail=f"Bahan {ingredient_id} tidak ditemukan.")
            current_stock = max(0.0, float(ing["stock"]))
            if qty > current_stock + 1e-9:
                raise HTTPException(
                    status_code=409,
                    detail=f"Jumlah pengurangan ({qty} {ing['unit']}) melebihi sisa stok {ing['name']} ({round(current_stock, 2)} {ing['unit']}).",
                )
            conn.execute(
                "UPDATE ingredients SET stock = MAX(0, ROUND(stock - ?, 2)) WHERE id = ?",
                (qty, ingredient_id),
            )
            existing_sc = conn.execute(
                "SELECT opening, closing FROM stock_counts WHERE date = ? AND ingredient_id = ?",
                (bdate, ingredient_id),
            ).fetchone()
            if existing_sc:
                conn.execute(
                    "UPDATE stock_counts SET closing = MAX(0, ROUND(closing - ?, 2)), updated_at = ? "
                    "WHERE date = ? AND ingredient_id = ?",
                    (qty, now, bdate, ingredient_id),
                )
            else:
                new_closing = max(0.0, round(current_stock - qty, 2))
                conn.execute(
                    "INSERT INTO stock_counts (date, ingredient_id, opening, closing, updated_at) "
                    "VALUES (?, ?, ?, ?, ?)",
                    (bdate, ingredient_id, current_stock, new_closing, now),
                )
            conn.execute(
                """
                INSERT INTO ingredient_losses (date, ingredient_id, qty, reason, created_at)
                VALUES (?, ?, ?, ?, ?)
                """,
                (bdate, ingredient_id, qty, reason, now),
            )
            updated_ing = conn.execute(
                "SELECT id, name, unit, stock, min_stock, pack_size, unit_price, supplier_id "
                "FROM ingredients WHERE id = ?",
                (ingredient_id,),
            ).fetchone()
            inv = inventory.check_inventory(conn)
            caps = inventory.compute_menu_capacities(conn)
        return {
            "ingredient": {
                "ingredient_id": updated_ing["id"],
                "nama": updated_ing["name"],
                "satuan": updated_ing["unit"],
                "stok_saat_ini": round(float(updated_ing["stock"]), 2),
                "stok_minimum": round(float(updated_ing["min_stock"]), 2),
                "ukuran_kemasan": float(updated_ing["pack_size"]),
            },
            "deducted_qty": qty,
            "reason": reason,
            "inventory": inv,
            "menu_capacities": caps,
        }

    @app.post("/api/menus")
    async def api_create_menu(body: MenuCreateBody):
        """Buat menu baru beserta resepnya; otomatis membuat bahan baku baru bila belum ada di DB."""
        now = db.now_iso()
        bdate = _bdate()
        name = body.name.strip()
        if not name:
            raise HTTPException(status_code=400, detail="Nama produk wajib diisi.")
        with db.session(_cfg().database_path) as conn:
            dup = conn.execute(
                "SELECT id, name FROM menu WHERE LOWER(name) = LOWER(?)", (name,)
            ).fetchone()
            if dup:
                raise HTTPException(status_code=409, detail=f"Produk '{dup['name']}' sudah terdaftar di daftar menu.")

            def _next_id(table: str, prefix: str) -> str:
                nums = []
                for r in conn.execute(f"SELECT id FROM {table}").fetchall():
                    raw = str(r["id"])
                    if raw.startswith(prefix) and raw[len(prefix):].isdigit():
                        nums.append(int(raw[len(prefix):]))
                return f"{prefix}{(max(nums) if nums else 0) + 1:02d}"

            sup_rows = conn.execute("SELECT id FROM suppliers ORDER BY id").fetchall()
            valid_suppliers = {r["id"] for r in sup_rows}
            default_supplier = sup_rows[0]["id"] if sup_rows else "S01"

            created_ingredients: list[dict] = []
            recipe_qty_by_ing: dict[str, float] = {}
            ing_info: dict[str, dict] = {}

            for r_row in conn.execute("SELECT id, name, unit, stock FROM ingredients").fetchall():
                ing_info[r_row["id"]] = {
                    "id": r_row["id"],
                    "name": r_row["name"],
                    "unit": r_row["unit"],
                    "stock": float(r_row["stock"]),
                }

            for item in body.recipe:
                matched_id: str | None = None
                req_id = (item.ingredient_id or "").strip()
                req_name = (item.name or "").strip()
                if req_id and req_id in ing_info:
                    matched_id = req_id
                elif req_name:
                    for iid, info in ing_info.items():
                        if info["name"].strip().lower() == req_name.lower():
                            matched_id = iid
                            break

                if matched_id is None:
                    if not req_name:
                        raise HTTPException(status_code=400, detail="Nama bahan baku baru wajib diisi.")
                    new_id = _next_id("ingredients", "I")
                    sup_id = item.supplier_id if item.supplier_id in valid_suppliers else default_supplier
                    init_stock = round(float(item.initial_stock), 2)
                    min_stock = round(float(item.min_stock), 2)
                    pack_size = round(float(item.pack_size), 2)
                    unit = item.unit.strip() or "kg"
                    unit_price = int(item.unit_price)
                    conn.execute(
                        """
                        INSERT INTO ingredients (id, name, unit, stock, min_stock, pack_size, unit_price, supplier_id)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                        """,
                        (new_id, req_name, unit, init_stock, min_stock, pack_size, unit_price, sup_id),
                    )
                    conn.execute(
                        """
                        INSERT OR REPLACE INTO stock_counts (date, ingredient_id, opening, closing, updated_at)
                        VALUES (?, ?, ?, ?, ?)
                        """,
                        (bdate, new_id, init_stock, init_stock, now),
                    )
                    matched_id = new_id
                    ing_info[new_id] = {
                        "id": new_id,
                        "name": req_name,
                        "unit": unit,
                        "stock": init_stock,
                    }
                    created_ingredients.append({
                        "ingredient_id": new_id,
                        "nama": req_name,
                        "satuan": unit,
                        "stok_awal": init_stock,
                    })

                recipe_qty_by_ing[matched_id] = round(
                    recipe_qty_by_ing.get(matched_id, 0.0) + float(item.qty_per_portion), 4
                )

            if not recipe_qty_by_ing:
                raise HTTPException(status_code=400, detail="Tambahkan minimal 1 bahan baku pada resep.")

            if body.initial_stock > 0:
                shortages: list[str] = []
                max_possible: int | None = None
                for iid, per in recipe_qty_by_ing.items():
                    info = ing_info[iid]
                    avail = max(0.0, info["stock"])
                    needed = round(body.initial_stock * per, 4)
                    possible = max(0, math.floor((avail + 1e-9) / per))
                    if max_possible is None or possible < max_possible:
                        max_possible = possible
                    if avail + 1e-9 < needed:
                        kurang = round(needed - avail, 2)
                        shortages.append(f"{info['name']} (kurang {kurang} {info['unit']})")
                if shortages:
                    raise HTTPException(
                        status_code=409,
                        detail=(
                            f"Bahan baku tidak cukup untuk stok awal {body.initial_stock} {name}. "
                            f"Maksimal saat ini: {max_possible or 0}. Kekurangan: {', '.join(shortages[:3])}."
                        ),
                    )

            menu_id = _next_id("menu", "M")
            cat_slug = body.category.strip().lower().replace(" ", "_") or "makanan"
            conn.execute(
                "INSERT INTO menu (id, name, price, category, active) VALUES (?, ?, ?, ?, 1)",
                (menu_id, name, int(body.price), cat_slug),
            )
            recipe_saved: list[dict] = []
            for iid, per in recipe_qty_by_ing.items():
                conn.execute(
                    "INSERT INTO recipes (menu_id, ingredient_id, qty_per_portion) VALUES (?, ?, ?)",
                    (menu_id, iid, per),
                )
                recipe_saved.append({
                    "ingredient_id": iid,
                    "nama": ing_info[iid]["name"],
                    "takaran": per,
                    "satuan": ing_info[iid]["unit"],
                })

            if body.initial_stock > 0:
                ingredients_used: list[dict] = []
                for iid, per in recipe_qty_by_ing.items():
                    used = round(body.initial_stock * per, 4)
                    conn.execute(
                        "UPDATE ingredients SET stock = MAX(0, ROUND(stock - ?, 2)) WHERE id = ?",
                        (used, iid),
                    )
                    conn.execute(
                        "UPDATE stock_counts SET closing = MAX(0, ROUND(closing - ?, 2)), updated_at = ? "
                        "WHERE date = ? AND ingredient_id = ?",
                        (used, now, bdate, iid),
                    )
                    ingredients_used.append({
                        "ingredient_id": iid,
                        "nama": ing_info[iid]["name"],
                        "qty": round(used, 2),
                        "satuan": ing_info[iid]["unit"],
                    })
                conn.execute(
                    """
                    INSERT INTO production_logs (date, menu_id, product, qty, ingredients_used_json, note, created_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?)
                    """,
                    (bdate, menu_id, name, int(body.initial_stock), db.to_json(ingredients_used), "Stok awal produk baru", now),
                )

            inv = inventory.check_inventory(conn)
            caps = inventory.compute_menu_capacities(conn)
        return {
            "menu": {"id": menu_id, "name": name, "price": int(body.price), "category": cat_slug},
            "created_ingredients": created_ingredients,
            "recipe": recipe_saved,
            "inventory": inv,
            "menu_capacities": caps,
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

    @app.post("/api/purchase-orders/{po_id}/receive")
    async def api_receive_po(po_id: str):
        try:
            return apv_svc.receive_po(_cfg(), po_id)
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

    return app


app = create_app()
