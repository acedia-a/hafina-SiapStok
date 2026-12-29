"""Perencana berbasis aturan (deterministic fallback) saat GROQ_API_KEY kosong atau LLM gagal."""
from __future__ import annotations

import re
from datetime import date, timedelta

_ISO_DATE = re.compile(r"\b(20\d{2}-\d{2}-\d{2})\b")
_DAYS_RE = re.compile(r"\b(\d+)\s*hari\b", re.I)
_SAFETY_RE = re.compile(r"(?:safety|pengaman|cadangan)\s*(?:stok|stock)?\s*(\d{1,2})\s*%?", re.I)

_HELP_KW = (
    "apa saja yang bisa", "apa yang bisa kamu", "bisa bantu apa", "fitur apa",
    "cara pakai", "bantuan", "help", "siapa kamu", "kamu bisa apa", "halo", "hai",
)
_ADVICE_KW = (
    "saran", "tips", "strategi", "promo", "tingkatkan", "meningkatkan",
    "pelanggan", "marketing", "pemasaran", "harga jual", "hemat", "rugi", "untung",
)
_CLOSING_KW = ("tutup buku", "closing", "tutup kas")
_AUDIT_KW = ("rekap", "anomali", "rekonsiliasi", "selisih", "audit", "penjualan", "omzet")
_RESTOCK_KW = ("restock", "belanja", "pesan", "stok", "purchase order", "po ", " po", "pemasok", "supplier", "prediksi", "besok")


def parse_target_date(command: str, default_date: str) -> str:
    m = _ISO_DATE.search(command)
    if m:
        try:
            date.fromisoformat(m.group(1))
            return m.group(1)
        except ValueError:
            pass
    if "kemarin" in command.lower():
        return (date.fromisoformat(default_date) - timedelta(days=1)).isoformat()
    return default_date


def plan_from_command(command: str, business_date: str, default_safety_pct: float = 15.0) -> dict:
    low = f" {command.lower()} "
    target_date = parse_target_date(command, business_date)

    days_m = _DAYS_RE.search(command)
    days = max(1, min(int(days_m.group(1)), 7)) if days_m else 1

    safety_m = _SAFETY_RE.search(command)
    safety_pct = float(safety_m.group(1)) if safety_m else float(default_safety_pct)

    has_closing = any(kw in low for kw in _CLOSING_KW)
    has_audit = any(kw in low for kw in _AUDIT_KW)
    # Kata "stok" pada perintah audit berarti pengecekan, bukan belanja
    has_restock = any(kw in low for kw in _RESTOCK_KW if not (has_audit and kw == "stok"))
    has_help = any(kw in low for kw in _HELP_KW)
    has_advice = any(kw in low for kw in _ADVICE_KW)

    if has_help and not (has_closing or has_audit or has_restock):
        return {
            "intent": "help_capabilities",
            "target_date": target_date,
            "days": days,
            "safety_pct": safety_pct,
            "steps": ["Menjelaskan kemampuan Asisten AI untuk operasional UMKM"],
            "tool_calls": [],
        }

    if has_advice and not (has_closing or has_restock or any(kw in low for kw in _AUDIT_KW[:5])):
        return {
            "intent": "umkm_advice",
            "target_date": target_date,
            "days": days,
            "safety_pct": safety_pct,
            "steps": ["Menyusun saran praktis pengembangan usaha UMKM"],
            "tool_calls": [],
        }

    if has_closing and not has_restock:
        intent = "closing_only"
        steps = [
            f"Rekap penjualan untuk periode tutup buku ({target_date})",
            "Periksa catatan transaksi yang janggal",
            "Cocokkan pemakaian stok fisik dengan takaran resep",
            "Siapkan draf Tutup Buku Bulanan (1x per bulan) untuk persetujuan pemilik",
        ]
        tool_calls = [
            ("get_sales_summary", {"date": target_date}),
            ("detect_transaction_anomalies", {"date": target_date}),
            ("reconcile_stock", {"date": target_date}),
            ("propose_daily_closing", {"date": target_date}),
        ]
    elif has_audit and not has_restock:
        intent = "audit_only"
        steps = [
            f"Rekap penjualan untuk {target_date}",
            "Periksa catatan transaksi yang janggal",
            "Cocokkan pemakaian stok fisik dengan takaran resep",
        ]
        tool_calls = [
            ("get_sales_summary", {"date": target_date}),
            ("detect_transaction_anomalies", {"date": target_date}),
            ("reconcile_stock", {"date": target_date}),
        ]
    elif has_restock and not has_closing and not has_audit:
        intent = "restock_only"
        steps = [
            f"Perkirakan kebutuhan menu untuk {days} hari ke depan",
            "Periksa posisi stok bahan baku saat ini",
            f"Hitung rencana belanja bahan dengan stok pengaman {int(safety_pct)}%",
            "Siapkan draf pesanan per pemasok untuk persetujuan pemilik",
        ]
        tool_calls = [
            ("forecast_demand", {"days": days}),
            ("check_inventory", {}),
            ("calculate_restock", {"safety_pct": safety_pct, "days": days}),
        ]
    else:
        intent = "full"
        steps = [
            f"Rekap penjualan harian untuk {target_date}",
            "Periksa catatan transaksi dan cocokkan stok fisik dengan resep",
            f"Perkirakan permintaan {days} hari ke depan dan cek bahan menipis",
            f"Hitung rencana belanja per pemasok (stok pengaman {int(safety_pct)}%)",
            "Siapkan draf pesanan belanja untuk persetujuan pemilik",
        ]
        tool_calls = [
            ("get_sales_summary", {"date": target_date}),
            ("detect_transaction_anomalies", {"date": target_date}),
            ("reconcile_stock", {"date": target_date}),
            ("forecast_demand", {"days": days}),
            ("check_inventory", {}),
            ("calculate_restock", {"safety_pct": safety_pct, "days": days}),
        ]
        # Tutup buku hanya diajukan bila diminta secara eksplisit
        if has_closing:
            steps[-1] = "Siapkan draf Tutup Buku Bulanan dan pesanan belanja untuk persetujuan pemilik"
            tool_calls.append(("propose_daily_closing", {"date": target_date}))

    return {
        "intent": intent,
        "target_date": target_date,
        "days": days,
        "safety_pct": safety_pct,
        "steps": steps,
        "tool_calls": tool_calls,
    }


def rules_summary(facts: dict, approvals: list[dict], target_date: str) -> str:
    """Ringkasan deterministik berformat rapi & mudah dipahami pemilik UMKM."""
    if not facts or (len(facts) == 1 and "create_plan" in facts):
        plan_steps = (facts.get("create_plan") or {}).get("plan") or []
        step_txt = " ".join(plan_steps).lower()
        if "saran" in step_txt:
            return (
                "**Saran Praktis untuk Usaha UMKM Anda**\n"
                "- **Paket Bundling Menu:** Gabungkan menu terlaris dengan minuman agar nilai belanja per pelanggan naik.\n"
                "- **Kontrol Bahan Baku:** Cek bahan yang cepat menipis setiap sore agar tidak kehabisan saat jam ramai.\n"
                "- **Catat Semua Transaksi Non-Tunai:** Pastikan setiap pembayaran QRIS dan transfer tercatat nominalnya.\n\n"
                "Hubungkan **Groq API Key** (ikon `?` di atas) untuk diskusi strategi yang lebih mendalam."
            )
        return (
            "**Halo! Berikut hal yang bisa saya bantu untuk usaha Anda:**\n"
            "- **Audit Transaksi:** Menghitung total penjualan dan mengecek catatan transaksi janggal.\n"
            "- **Tutup Buku Bulanan:** Merekap satu bulan penuh, 1 kali per bulan, dibuka tanggal 25 sampai akhir bulan.\n"
            "- **Cek & Rekonsiliasi Stok:** Mencocokkan pemakaian bahan baku harian dengan takaran resep.\n"
            "- **Prediksi & Rencana Belanja:** Memperkirakan kebutuhan menu besok dan menyusun draf pesanan ke pemasok.\n"
            "- **Konsultasi UMKM:** Memberi saran promo, pengaturan stok, dan peningkatan omzet.\n\n"
            "Cukup ketik perintah yang Anda inginkan di kolom bawah ini!"
        )

    lines: list[str] = ["**Ringkasan Operasional**"]

    s = facts.get("get_sales_summary")
    if isinstance(s, dict) and "jumlah_transaksi" in s:
        lines.append(
            f"- **Penjualan ({s['tanggal_teks']}):** {s['jumlah_transaksi']} transaksi "
            f"({s['total_porsi']} porsi) dengan estimasi omzet **{s['omzet_estimasi_teks']}**."
        )

    a = facts.get("detect_transaction_anomalies")
    if isinstance(a, dict) and "jumlah_anomali" in a:
        lines.append(f"- **Catatan Transaksi:** Ada **{a['jumlah_anomali']} transaksi** yang perlu dicek kembali.")

    r = facts.get("reconcile_stock")
    if isinstance(r, dict) and r.get("ada_hitung_stok"):
        if r.get("jumlah_selisih", 0) > 0:
            selisih_names = [it["nama"] for it in r.get("items", []) if it.get("status") == "selisih"]
            lines.append(
                f"- **Pengecekan Stok:** Pemakaian **{', '.join(selisih_names)}** sedikit berbeda dari takaran resep (di atas 5%), disarankan dicek bersama tim dapur."
            )
        else:
            lines.append("- **Pengecekan Stok:** Pemakaian seluruh bahan baku sudah sesuai dengan takaran resep.")

    fc = facts.get("forecast_demand")
    if isinstance(fc, dict) and "total_prediksi_porsi" in fc:
        lines.append(
            f"- **Perkiraan Kebutuhan ({fc['horizon_hari']} hari):** Sekitar **{fc['total_prediksi_porsi']} porsi** "
            f"(estimasi omzet {fc['total_prediksi_omzet_teks']})."
        )

    rs = facts.get("calculate_restock")
    if isinstance(rs, dict) and "total_belanja_teks" in rs:
        lines.append(
            f"- **Rencana Belanja:** {rs['jumlah_bahan_perlu_pesan']} bahan dari {rs['jumlah_pemasok']} pemasok "
            f"dengan estimasi total **{rs['total_belanja_teks']}**."
        )

    closing_res = facts.get("propose_daily_closing")
    if isinstance(closing_res, dict) and closing_res.get("status") in ("sudah_ditutup", "di_luar_jadwal"):
        lines[:0] = ["**Tutup Buku Belum Bisa Dilakukan**", f"- {closing_res.get('alasan')}", ""]
    elif isinstance(closing_res, dict) and closing_res.get("summary"):
        lines.append(f"- **{closing_res['title']}:** {closing_res['summary']}")

    lines.append("")
    if approvals:
        lines.append(
            f"**Langkah Berikutnya:** Terdapat **{len(approvals)} usulan** di bagian **Persetujuan**. "
            "Silakan tinjau, ubah jumlah bila perlu, lalu setujui atau tolak."
        )
    else:
        lines.append(f"**Selesai:** Pemeriksaan untuk {target_date} sudah selesai.")

    return "\n".join(lines)
