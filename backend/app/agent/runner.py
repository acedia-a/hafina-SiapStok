"""Orkestrator agen SiapStok: loop tool calling LLM + guardrail angka/etika + fallback deterministik."""
from __future__ import annotations

import asyncio
import logging
import re
import time
from datetime import datetime, timedelta
from typing import Any

import httpx

from .. import db, guardrails, seed
from ..config import WIB, Settings
from ..llm.client import LLMClient, LLMUnavailable, strip_think
from . import planner, prompts, scope_guard, tools
from .tools import ToolContext

log = logging.getLogger("siapstok.runner")

_UNETHICAL_RE = re.compile(
    r"\b(mencuri|pencurian|curang|kecurangan|korupsi|menggelapkan|gelapkan|penipuan|menipu|pencuri|maling)\b",
    re.I,
)

# Pertanyaan pasar dijawab dengan estimasi umum, jadi angkanya tidak dicocokkan dengan data tool
_EXTERNAL_MARKET_RE = re.compile(
    r"\b(harga\s+pasar(an)?|harga\s+jual|harga\s+bahan(\s+baku)?|pasaran|"
    r"saingan|kompetitor|pesaing|toko\s+lain|"
    r"rekomendasi\s+(toko|pasar|pemasok|supplier|distributor)|"
    r"(toko|pasar|cari|info|daftar)\s+(pemasok|supplier|distributor|bahan\s+baku))\b",
    re.I,
)

_TOOL_LABELS: dict[str, str] = {
    "create_plan": "Menyusun rencana kerja agen",
    "get_sales_summary": "Mengambil ringkasan penjualan harian",
    "detect_transaction_anomalies": "Mendeteksi anomali transaksi",
    "reconcile_stock": "Merekonsiliasi stok fisik terhadap resep",
    "forecast_demand": "Memprediksi permintaan (Random Forest)",
    "check_inventory": "Memeriksa posisi stok bahan baku",
    "calculate_restock": "Menghitung kebutuhan belanja per pemasok",
    "propose_daily_closing": "Mengajukan draf Tutup Buku Bulanan (HITL)",
    "propose_purchase_order": "Mengajukan draf Purchase Order (HITL)",
}


class RunnerError(Exception):
    def __init__(self, status_code: int, message: str, code: str = ""):
        super().__init__(message)
        self.status_code = status_code
        self.message = message
        self.code = code


def _check_summary_guardrails(summary: str, facts: dict, command: str = "") -> list[str]:
    issues: list[str] = []
    has_data_facts = bool(set(facts.keys()) - {"create_plan"})
    if has_data_facts and not _EXTERNAL_MARKET_RE.search(command):
        bad_nums = guardrails.check_output({"summary": summary}, facts)
        if bad_nums:
            issues.append("Angka tidak didukung data tool: " + ", ".join(bad_nums))
    bad_words = sorted({m.group(0).lower() for m in _UNETHICAL_RE.finditer(summary)})
    if bad_words:
        issues.append("Kata bernada tuduhan tidak diperbolehkan: " + ", ".join(bad_words))
    closing = facts.get("propose_daily_closing") or {}
    false_claims = scope_guard.check_false_execution_claims(
        summary, closing_already_done=closing.get("status") == "sudah_ditutup"
    )
    if false_claims:
        issues.extend(false_claims)
    if "```" in summary or summary.lstrip().startswith("{"):
        issues.append("Format tidak boleh memuat blok kode atau JSON mentah; tulis ringkasan teks biasa.")
    if len(summary.split()) > 260:
        issues.append("Ringkasan terlalu panjang (>260 kata); ringkas menjadi maksimal 220 kata.")
    return issues


class AgentRunner:
    def __init__(self, settings: Settings, llm: LLMClient, http: httpx.AsyncClient):
        self.settings = settings
        self.llm = llm
        self.http = http
        self._tasks: dict[str, asyncio.Task] = {}
        self._lock = asyncio.Lock()

    def _current_business_date(self) -> str:
        return seed.current_business_date(self.settings)

    def has_active_run(self) -> str | None:
        for rid, t in list(self._tasks.items()):
            if not t.done():
                return rid
            self._tasks.pop(rid, None)
        with db.session(self.settings.database_path) as conn:
            row = conn.execute(
                "SELECT id FROM agent_runs WHERE status = 'running' ORDER BY created_at DESC LIMIT 1"
            ).fetchone()
        return str(row["id"]) if row else None

    async def start(self, command: str) -> dict:
        scope = scope_guard.check_command_scope(command)
        if not scope.allowed:
            raise RunnerError(422, scope.reason, code=scope.code)

        async with self._lock:
            bdate = self._current_business_date()
            active = self.has_active_run()
            if active:
                raise RunnerError(
                    409,
                    f"Agen masih menjalankan perintah lain ({active}). Tunggu sampai selesai sebelum memulai perintah baru.",
                )

            # Rate limit per jam
            one_hour_ago = (datetime.now(WIB) - timedelta(hours=1)).isoformat(timespec="seconds")
            with db.session(self.settings.database_path) as conn:
                recent = conn.execute(
                    "SELECT COUNT(*) FROM agent_runs WHERE created_at >= ?",
                    (one_hour_ago,),
                ).fetchone()[0]
                if recent >= self.settings.max_runs_per_hour:
                    raise RunnerError(
                        429,
                        f"Batas maksimal {self.settings.max_runs_per_hour} sesi agen per jam tercapai. Coba lagi sebentar.",
                    )

                run_id = db.new_run_id()
                now = db.now_iso()
                init_mode = "llm" if self.settings.llm_enabled else "rules"
                conn.execute(
                    """
                    INSERT INTO agent_runs (id, command, status, mode, business_date, plan_json, created_at, updated_at)
                    VALUES (?, ?, 'running', ?, ?, '[]', ?, ?)
                    """,
                    (run_id, command.strip(), init_mode, bdate, now, now),
                )

            task = asyncio.create_task(self._execute(run_id, command.strip(), bdate))
            self._tasks[run_id] = task
            return self.get_run(run_id)

    async def wait(self, run_id: str) -> dict:
        task = self._tasks.get(run_id)
        if task is not None:
            await task
        return self.get_run(run_id)

    def get_run(self, run_id: str) -> dict:
        with db.session(self.settings.database_path) as conn:
            row = conn.execute("SELECT * FROM agent_runs WHERE id = ?", (run_id,)).fetchone()
            if not row:
                raise RunnerError(404, f"Sesi agen {run_id} tidak ditemukan.")
            steps = conn.execute(
                "SELECT * FROM agent_steps WHERE run_id = ? ORDER BY seq ASC", (run_id,)
            ).fetchall()
            approvals = conn.execute(
                "SELECT * FROM approvals WHERE run_id = ? ORDER BY created_at ASC, id ASC", (run_id,)
            ).fetchall()

        return {
            "id": row["id"],
            "command": row["command"],
            "status": row["status"],
            "mode": row["mode"],
            "model": row["model"],
            "business_date": row["business_date"],
            "plan": db.from_json(row["plan_json"], []),
            "summary": row["summary"],
            "error": row["error"],
            "created_at": row["created_at"],
            "updated_at": row["updated_at"],
            "steps": [
                {
                    "id": s["id"],
                    "seq": s["seq"],
                    "kind": s["kind"],
                    "title": s["title"],
                    "tool_name": s["tool_name"],
                    "status": s["status"],
                    "input": db.from_json(s["input_json"], None),
                    "output": db.from_json(s["output_json"], None),
                    "detail": s["detail"],
                    "duration_ms": s["duration_ms"],
                    "created_at": s["created_at"],
                }
                for s in steps
            ],
            "approvals": [
                {
                    "id": a["id"],
                    "run_id": a["run_id"],
                    "kind": a["kind"],
                    "title": a["title"],
                    "summary": a["summary"],
                    "status": a["status"],
                    "payload": db.from_json(a["payload_json"], {}),
                    "edited_payload": db.from_json(a["edited_payload_json"], None),
                    "decision_note": a["decision_note"],
                    "decided_at": a["decided_at"],
                    "created_at": a["created_at"],
                }
                for a in approvals
            ],
        }

    def list_runs(self, limit: int = 20) -> list[dict]:
        with db.session(self.settings.database_path) as conn:
            rows = conn.execute(
                """
                SELECT r.*,
                       (SELECT COUNT(*) FROM approvals a WHERE a.run_id = r.id AND a.status = 'pending') AS pending_count,
                       (SELECT COUNT(*) FROM approvals a WHERE a.run_id = r.id) AS total_approvals
                FROM agent_runs r
                ORDER BY r.created_at DESC
                LIMIT ?
                """,
                (limit,),
            ).fetchall()
        return [
            {
                "id": r["id"],
                "command": r["command"],
                "status": r["status"],
                "mode": r["mode"],
                "model": r["model"],
                "business_date": r["business_date"],
                "plan": db.from_json(r["plan_json"], []),
                "summary": r["summary"],
                "error": r["error"],
                "pending_approvals": int(r["pending_count"]),
                "total_approvals": int(r["total_approvals"]),
                "created_at": r["created_at"],
                "updated_at": r["updated_at"],
            }
            for r in rows
        ]

    def _log_step(
        self,
        run_id: str,
        seq_ref: list[int],
        kind: str,
        title: str,
        tool_name: str | None = None,
        status: str = "ok",
        input_data: Any = None,
        output_data: Any = None,
        detail: str | None = None,
        duration_ms: int = 0,
    ) -> None:
        seq_ref[0] += 1
        with db.session(self.settings.database_path) as conn:
            conn.execute(
                """
                INSERT INTO agent_steps (
                    run_id, seq, kind, title, tool_name, status,
                    input_json, output_json, detail, duration_ms, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    run_id,
                    seq_ref[0],
                    kind,
                    title,
                    tool_name,
                    status,
                    db.to_json(input_data) if input_data is not None else None,
                    db.to_json(output_data) if output_data is not None else None,
                    detail,
                    duration_ms,
                    db.now_iso(),
                ),
            )

    def _run_tool_and_record(
        self,
        ctx: ToolContext,
        seq_ref: list[int],
        facts: dict[str, Any],
        completed_tools: set[str],
        proposed_suppliers: set[str],
        name: str,
        raw_args: Any,
    ) -> dict:
        t0 = time.perf_counter()
        try:
            with db.session(self.settings.database_path) as conn:
                parsed_args, result = tools.execute_tool(conn, ctx, name, raw_args)
            ms = int((time.perf_counter() - t0) * 1000)
            kind = "plan" if name == "create_plan" else "tool"
            title = _TOOL_LABELS.get(name, f"Menjalankan {name}")
            if name == "propose_purchase_order" and parsed_args.get("supplier_id"):
                title = f"Mengajukan draf PO pemasok {parsed_args['supplier_id']}"
                proposed_suppliers.add(str(parsed_args["supplier_id"]).upper())

            self._log_step(
                ctx.run_id,
                seq_ref,
                kind=kind,
                title=title,
                tool_name=name,
                status="ok",
                input_data=parsed_args,
                output_data=result,
                duration_ms=ms,
            )
            completed_tools.add(name)
            if name == "propose_purchase_order":
                facts.setdefault("propose_purchase_order", []).append(result)
            else:
                facts[name] = result
            return result
        except Exception as e:
            ms = int((time.perf_counter() - t0) * 1000)
            err = {"error": str(e)}
            self._log_step(
                ctx.run_id,
                seq_ref,
                kind="tool",
                title=f"Gagal menjalankan {name}",
                tool_name=name,
                status="error",
                input_data=raw_args if isinstance(raw_args, dict) else {"raw": str(raw_args)[:200]},
                output_data=err,
                detail=str(e),
                duration_ms=ms,
            )
            return err

    def _run_rules_remaining(
        self,
        ctx: ToolContext,
        command: str,
        seq_ref: list[int],
        facts: dict[str, Any],
        completed_tools: set[str],
        proposed_suppliers: set[str],
    ) -> str:
        plan = planner.plan_from_command(command, ctx.business_date, self.settings.safety_pct)

        if "create_plan" not in completed_tools:
            self._run_tool_and_record(
                ctx, seq_ref, facts, completed_tools, proposed_suppliers,
                "create_plan", {"steps": plan["steps"]},
            )

        for tname, targs in plan["tool_calls"]:
            if tname in completed_tools:
                continue
            self._run_tool_and_record(
                ctx, seq_ref, facts, completed_tools, proposed_suppliers, tname, targs
            )

        # Jika rencana mencakup restock, pastikan setiap pemasok yang butuh barang diajukan PO-nya
        if plan["intent"] in ("full", "restock_only", "audit_and_restock"):
            rs = facts.get("calculate_restock")
            if isinstance(rs, dict) and isinstance(rs.get("per_pemasok"), list):
                for sup in rs["per_pemasok"]:
                    sid = str(sup["supplier_id"]).upper()
                    if sid in proposed_suppliers:
                        continue
                    self._run_tool_and_record(
                        ctx,
                        seq_ref,
                        facts,
                        completed_tools,
                        proposed_suppliers,
                        "propose_purchase_order",
                        {
                            "supplier_id": sid,
                            "safety_pct": plan["safety_pct"],
                            "days": plan["days"],
                        },
                    )

        with db.session(self.settings.database_path) as conn:
            apv_rows = conn.execute(
                "SELECT id, kind, title FROM approvals WHERE run_id = ? AND status = 'pending'",
                (ctx.run_id,),
            ).fetchall()
        apvs = [dict(r) for r in apv_rows]
        return planner.rules_summary(facts, apvs, plan["target_date"])

    async def _execute(self, run_id: str, command: str, business_date: str) -> None:
        seq_ref = [0]
        facts: dict[str, Any] = {}
        completed_tools: set[str] = set()
        proposed_suppliers: set[str] = set()
        ctx = ToolContext(run_id=run_id, business_date=business_date, safety_pct=self.settings.safety_pct)
        mode = "llm" if self.settings.llm_enabled else "rules"
        model_used: str | None = None
        summary = ""

        try:
            if self.settings.llm_enabled:
                messages: list[dict] = [
                    {"role": "system", "content": prompts.SYSTEM_PROMPT},
                    {
                        "role": "user",
                        "content": prompts.build_user_prompt(
                            command,
                            self.settings.business_name,
                            self.settings.owner_name,
                            business_date,
                        ),
                    },
                ]
                specs = tools.tool_specs()
                llm_turns = 0
                guardrail_retried = False
                fell_back = False

                try:
                    for _turn in range(self.settings.agent_max_turns):
                        msg, model = await self.llm.chat_with_tools(messages, specs, max_tokens=1500)
                        llm_turns += 1
                        model_used = model
                        with db.session(self.settings.database_path) as conn:
                            conn.execute(
                                "UPDATE agent_runs SET model = ?, updated_at = ? WHERE id = ?",
                                (model_used, db.now_iso(), run_id),
                            )

                        tool_calls = msg.get("tool_calls") or []
                        content_clean = strip_think(msg.get("content") or "")

                        if tool_calls:
                            messages.append(
                                {
                                    "role": "assistant",
                                    "content": msg.get("content") or "",
                                    "tool_calls": tool_calls,
                                }
                            )
                            if content_clean:
                                self._log_step(
                                    run_id,
                                    seq_ref,
                                    kind="thought",
                                    title="Penalaran agen",
                                    detail=content_clean[:400],
                                )
                            for tc in tool_calls:
                                fn = tc.get("function") or {}
                                fn_name = fn.get("name", "")
                                raw_args = fn.get("arguments", "{}")
                                res = self._run_tool_and_record(
                                    ctx,
                                    seq_ref,
                                    facts,
                                    completed_tools,
                                    proposed_suppliers,
                                    fn_name,
                                    raw_args,
                                )
                                messages.append(
                                    {
                                        "role": "tool",
                                        "tool_call_id": tc.get("id") or f"call_{seq_ref[0]}",
                                        "name": fn_name,
                                        "content": tools.compact_for_llm(res),
                                    }
                                )
                            continue

                        # Jawaban akhir tanpa tool call -> periksa guardrail angka, etika, kejujuran HITL & format
                        issues = _check_summary_guardrails(content_clean, facts, command)
                        if issues and not guardrail_retried:
                            guardrail_retried = True
                            self._log_step(
                                run_id,
                                seq_ref,
                                kind="thought",
                                title="Guardrail meminta revisi ringkasan",
                                status="ok",
                                detail="; ".join(issues),
                            )
                            messages.append({"role": "assistant", "content": content_clean})
                            messages.append(
                                {
                                    "role": "user",
                                    "content": (
                                        "Ringkasan sebelumnya belum lolos pemeriksaan keamanan/angka: "
                                        + "; ".join(issues)
                                        + ". Tulis ulang ringkasan maksimal 220 kata dalam Bahasa Indonesia, "
                                        "hanya gunakan angka data internal yang persis ada di hasil tool, dan gunakan bahasa audit yang netral."
                                    ),
                                }
                            )
                            continue

                        if issues or not content_clean:
                            self._log_step(
                                run_id,
                                seq_ref,
                                kind="fallback",
                                title="Menggunakan ringkasan deterministik terverifikasi",
                                detail="Ringkasan LLM belum lolos guardrail; sistem menyusun ringkasan langsung dari fakta tool.",
                            )
                            with db.session(self.settings.database_path) as conn:
                                apvs = [
                                    dict(r)
                                    for r in conn.execute(
                                        "SELECT id, kind, title FROM approvals WHERE run_id = ? AND status = 'pending'",
                                        (run_id,),
                                    ).fetchall()
                                ]
                            summary = planner.rules_summary(facts, apvs, business_date)
                        else:
                            summary = content_clean
                        break
                    else:
                        # Batas turn tercapai
                        self._log_step(
                            run_id,
                            seq_ref,
                            kind="fallback",
                            title="Batas iterasi agen tercapai",
                            detail="Menyelesaikan sisa langkah secara deterministik.",
                        )
                        fell_back = True
                except LLMUnavailable as e:
                    fell_back = True
                    mode = "llm+rules" if llm_turns > 0 else "rules"
                    self._log_step(
                        run_id,
                        seq_ref,
                        kind="fallback",
                        title="Beralih ke perencana berbasis aturan (fallback)",
                        detail=f"Layanan LLM tidak tersedia ({str(e)[:160]}). Melanjutkan langkah tersisa secara deterministik.",
                    )

                if fell_back:
                    summary = self._run_rules_remaining(
                        ctx, command, seq_ref, facts, completed_tools, proposed_suppliers
                    )
            else:
                mode = "rules"
                summary = self._run_rules_remaining(
                    ctx, command, seq_ref, facts, completed_tools, proposed_suppliers
                )

            with db.session(self.settings.database_path) as conn:
                pending_count = conn.execute(
                    "SELECT COUNT(*) FROM approvals WHERE run_id = ? AND status = 'pending'",
                    (run_id,),
                ).fetchone()[0]
                final_status = "awaiting_approval" if pending_count > 0 else "completed"
                conn.execute(
                    """
                    UPDATE agent_runs
                    SET status = ?, mode = ?, model = ?, summary = ?, updated_at = ?
                    WHERE id = ?
                    """,
                    (final_status, mode, model_used, summary, db.now_iso(), run_id),
                )

            self._log_step(
                run_id,
                seq_ref,
                kind="final",
                title=(
                    "Menunggu persetujuan pemilik (HITL)"
                    if pending_count > 0
                    else "Sesi agen selesai"
                ),
                detail=summary,
            )
        except Exception as e:
            log.exception("Agent run %s gagal", run_id)
            self._log_step(
                run_id,
                seq_ref,
                kind="error",
                title="Terjadi kesalahan internal pada agen",
                status="error",
                detail=str(e),
            )
            with db.session(self.settings.database_path) as conn:
                conn.execute(
                    "UPDATE agent_runs SET status = 'failed', error = ?, updated_at = ? WHERE id = ?",
                    (str(e)[:500], db.now_iso(), run_id),
                )
        finally:
            self._tasks.pop(run_id, None)
