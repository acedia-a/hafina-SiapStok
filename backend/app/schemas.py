"""Skema Pydantic untuk permintaan API, transaksi, dan argumen tool agen."""
from __future__ import annotations

import datetime as dt
from typing import Any

from pydantic import BaseModel, Field


class Transaction(BaseModel):
    """Satu baris penjualan. `amount` kosong/0 berarti nominal TIDAK dicatat (bukan gratis)."""

    transaction_id: str
    date: dt.date | None = None
    session: str | None = None
    product: str
    qty: int = Field(ge=1)
    amount: int | None = Field(default=None, ge=0)
    payment_method: str = "unknown"
    channel: str | None = None
    note: str | None = None


# ---------- Request API ----------
class RunCreate(BaseModel):
    command: str = Field(min_length=2, max_length=300)


class ApproveBody(BaseModel):
    payload: dict[str, Any] | None = None
    note: str | None = Field(default=None, max_length=300)


class RejectBody(BaseModel):
    reason: str = Field(min_length=3, max_length=300)


class StockCountUpdate(BaseModel):
    closing: float = Field(ge=0)


class LLMVerifyRequest(BaseModel):
    api_key: str | None = Field(default=None, max_length=250)
    model_pin: str | None = Field(default=None, max_length=120)


class LLMConfigRequest(BaseModel):
    api_key: str = Field(min_length=1, max_length=250)
    model_pin: str = Field(default="", max_length=120)
    persist_env: bool = True
    verify_first: bool = True


# ---------- Parameter Tool Agen ----------
class CreatePlanArgs(BaseModel):
    steps: list[str] = Field(min_length=1, max_length=10)


class DateArgs(BaseModel):
    date: str | None = Field(default=None, description="Tanggal ISO YYYY-MM-DD; kosongkan untuk tanggal bisnis aktif.")


class ForecastDemandArgs(BaseModel):
    days: int = Field(default=1, ge=1, le=7, description="Jumlah hari ke depan yang diprediksi (1-7).")


class EmptyArgs(BaseModel):
    pass


class CalculateRestockArgs(BaseModel):
    safety_pct: float = Field(default=15.0, ge=0.0, le=100.0, description="Persentase stok pengaman (safety stock).")
    days: int = Field(default=1, ge=1, le=7, description="Jumlah hari kebutuhan yang dihitung (1-7).")


class ProposeDailyClosingArgs(BaseModel):
    date: str | None = Field(default=None, description="Tanggal tutup buku ISO YYYY-MM-DD.")
    note: str | None = Field(default=None, max_length=300, description="Catatan singkat agen untuk pemilik.")


class ProposePurchaseOrderArgs(BaseModel):
    supplier_id: str = Field(min_length=1, max_length=20, description="ID pemasok, mis. S01, S02, S03.")
    safety_pct: float = Field(default=15.0, ge=0.0, le=100.0, description="Persentase stok pengaman.")
    days: int = Field(default=1, ge=1, le=7, description="Horizon kebutuhan hari.")
    note: str | None = Field(default=None, max_length=300, description="Catatan untuk pemasok.")
