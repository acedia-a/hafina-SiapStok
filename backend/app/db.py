"""Lapisan basis data SQLite ringan (stdlib sqlite3, WAL mode, tanpa ORM)."""
from __future__ import annotations

import json
import secrets
import sqlite3
from contextlib import closing, contextmanager
from datetime import datetime
from pathlib import Path
from typing import Any, Iterator

from .config import WIB


def now_iso() -> str:
    return datetime.now(WIB).isoformat(timespec="seconds")


def to_json(obj: Any) -> str:
    return json.dumps(obj, ensure_ascii=False, default=str)


def from_json(text: str | None, default: Any = None) -> Any:
    if not text:
        return default
    try:
        return json.loads(text)
    except Exception:
        return default


def new_run_id() -> str:
    return f"RUN-{secrets.token_hex(3)}"


def new_approval_id() -> str:
    return f"APV-{secrets.token_hex(3)}"


def next_po_id(conn: sqlite3.Connection) -> str:
    row = conn.execute(
        "SELECT id FROM purchase_orders ORDER BY id DESC LIMIT 1"
    ).fetchone()
    if not row:
        return "PO-0001"
    try:
        num = int(str(row["id"]).split("-")[-1])
    except ValueError:
        num = conn.execute("SELECT COUNT(*) FROM purchase_orders").fetchone()[0]
    return f"PO-{num + 1:04d}"


def connect(path: Path | str) -> sqlite3.Connection:
    p = Path(path)
    p.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(p), check_same_thread=False, timeout=15.0)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA foreign_keys=ON")
    conn.execute("PRAGMA busy_timeout=5000")
    return conn


@contextmanager
def session(path: Path | str) -> Iterator[sqlite3.Connection]:
    with closing(connect(path)) as conn, conn:
        yield conn


SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS app_meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS menu (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    price INTEGER NOT NULL,
    category TEXT NOT NULL,
    active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS suppliers (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    contact TEXT NOT NULL,
    lead_time_days INTEGER NOT NULL DEFAULT 1,
    webhook_url TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS ingredients (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    unit TEXT NOT NULL,
    stock REAL NOT NULL,
    min_stock REAL NOT NULL,
    pack_size REAL NOT NULL,
    unit_price INTEGER NOT NULL,
    supplier_id TEXT NOT NULL REFERENCES suppliers(id)
);

CREATE TABLE IF NOT EXISTS recipes (
    menu_id TEXT NOT NULL REFERENCES menu(id),
    ingredient_id TEXT NOT NULL REFERENCES ingredients(id),
    qty_per_portion REAL NOT NULL,
    PRIMARY KEY (menu_id, ingredient_id)
);

CREATE TABLE IF NOT EXISTS transactions (
    id TEXT PRIMARY KEY,
    date TEXT NOT NULL,
    time TEXT NOT NULL,
    menu_id TEXT NOT NULL REFERENCES menu(id),
    product TEXT NOT NULL,
    qty INTEGER NOT NULL,
    amount INTEGER,
    payment_method TEXT NOT NULL,
    channel TEXT NOT NULL,
    note TEXT,
    order_id TEXT,
    cash_received INTEGER,
    change_amount INTEGER,
    ingredients_deducted INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS idx_transactions_date ON transactions(date);

CREATE TABLE IF NOT EXISTS production_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    date TEXT NOT NULL,
    menu_id TEXT NOT NULL REFERENCES menu(id),
    product TEXT NOT NULL,
    qty INTEGER NOT NULL,
    ingredients_used_json TEXT NOT NULL,
    note TEXT,
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_production_logs_date ON production_logs(date);

CREATE TABLE IF NOT EXISTS ingredient_losses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    date TEXT NOT NULL,
    ingredient_id TEXT NOT NULL REFERENCES ingredients(id),
    qty REAL NOT NULL,
    reason TEXT NOT NULL,
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ingredient_losses_date ON ingredient_losses(date);

CREATE TABLE IF NOT EXISTS stock_counts (
    date TEXT NOT NULL,
    ingredient_id TEXT NOT NULL REFERENCES ingredients(id),
    opening REAL NOT NULL,
    closing REAL NOT NULL,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (date, ingredient_id)
);

CREATE TABLE IF NOT EXISTS agent_runs (
    id TEXT PRIMARY KEY,
    command TEXT NOT NULL,
    status TEXT NOT NULL,
    mode TEXT NOT NULL DEFAULT 'rules',
    model TEXT,
    business_date TEXT NOT NULL,
    plan_json TEXT NOT NULL DEFAULT '[]',
    summary TEXT,
    error TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS agent_steps (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
    seq INTEGER NOT NULL,
    kind TEXT NOT NULL,
    title TEXT NOT NULL,
    tool_name TEXT,
    status TEXT NOT NULL DEFAULT 'ok',
    input_json TEXT,
    output_json TEXT,
    detail TEXT,
    duration_ms INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_agent_steps_run ON agent_steps(run_id, seq);

CREATE TABLE IF NOT EXISTS approvals (
    id TEXT PRIMARY KEY,
    run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
    kind TEXT NOT NULL,
    title TEXT NOT NULL,
    summary TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    payload_json TEXT NOT NULL,
    edited_payload_json TEXT,
    decision_note TEXT,
    decided_at TEXT,
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_approvals_run ON approvals(run_id);
CREATE INDEX IF NOT EXISTS idx_approvals_status ON approvals(status);

CREATE TABLE IF NOT EXISTS purchase_orders (
    id TEXT PRIMARY KEY,
    approval_id TEXT REFERENCES approvals(id),
    run_id TEXT REFERENCES agent_runs(id),
    supplier_id TEXT NOT NULL REFERENCES suppliers(id),
    supplier_name TEXT NOT NULL,
    business_date TEXT NOT NULL,
    items_json TEXT NOT NULL,
    total_amount INTEGER NOT NULL,
    note TEXT,
    status TEXT NOT NULL DEFAULT 'created',
    webhook_status TEXT NOT NULL DEFAULT 'pending',
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS daily_closings (
    business_date TEXT PRIMARY KEY,
    approval_id TEXT REFERENCES approvals(id),
    run_id TEXT REFERENCES agent_runs(id),
    total_transactions INTEGER NOT NULL,
    total_portions INTEGER NOT NULL,
    recorded_revenue INTEGER NOT NULL,
    estimated_revenue INTEGER NOT NULL,
    anomalies_count INTEGER NOT NULL DEFAULT 0,
    stock_issues_count INTEGER NOT NULL DEFAULT 0,
    summary_json TEXT NOT NULL,
    note TEXT,
    closed_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS webhook_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    po_id TEXT NOT NULL REFERENCES purchase_orders(id),
    target_url TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    status_code INTEGER,
    ok INTEGER NOT NULL DEFAULT 0,
    response_body TEXT,
    error TEXT,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS supplier_inbox (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    po_id TEXT,
    supplier_id TEXT,
    supplier_name TEXT,
    signature_valid INTEGER,
    payload_json TEXT NOT NULL,
    received_at TEXT NOT NULL
);
"""


def init_schema(path: Path | str) -> None:
    with session(path) as conn:
        conn.executescript(SCHEMA_SQL)
        columns = {r["name"] for r in conn.execute("PRAGMA table_info(transactions)")}
        if "order_id" not in columns:
            conn.execute("ALTER TABLE transactions ADD COLUMN order_id TEXT")
        if "cash_received" not in columns:
            conn.execute("ALTER TABLE transactions ADD COLUMN cash_received INTEGER")
        if "change_amount" not in columns:
            conn.execute("ALTER TABLE transactions ADD COLUMN change_amount INTEGER")
        if "ingredients_deducted" not in columns:
            conn.execute("ALTER TABLE transactions ADD COLUMN ingredients_deducted INTEGER NOT NULL DEFAULT 1")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_transactions_order ON transactions(order_id)")


def fail_interrupted_runs(path: Path | str) -> int:
    """Tutup sesi agen yang tertinggal berstatus 'running' karena server berhenti di tengah jalan."""
    with session(path) as conn:
        cur = conn.execute(
            "UPDATE agent_runs SET status = 'failed', updated_at = ?, "
            "error = 'Server berhenti saat agen masih bekerja. Silakan kirim ulang perintahnya.' "
            "WHERE status = 'running'",
            (now_iso(),),
        )
        return cur.rowcount


def get_meta(conn: sqlite3.Connection, key: str, default: str = "") -> str:
    row = conn.execute("SELECT value FROM app_meta WHERE key = ?", (key,)).fetchone()
    return str(row["value"]) if row else default


def set_meta(conn: sqlite3.Connection, key: str, value: str) -> None:
    conn.execute(
        "INSERT INTO app_meta (key, value) VALUES (?, ?) "
        "ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        (key, value),
    )
