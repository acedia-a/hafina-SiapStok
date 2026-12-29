"""Perencana berbasis aturan (deterministic fallback) saat GROQ_API_KEY kosong atau LLM gagal."""
from __future__ import annotations

import re
from datetime import date, timedelta

from ..formatting import tanggal

_ISO_DATE = re.compile(r"\b(20\d{2}-\d{2}-\d{2})\b")
_DAYS_RE = re.compile(r"\b(\d+)\s*hari\b", re.I)
_SAFETY_RE = re.compile(r"(?:safety|pengaman|cadangan)\s*(?:stok|stock)?\s*(\d{1,2})\s*%?", re.I)



def _words(*phrases: str) -> re.Pattern[str]:
    """Cocokkan kata utuh, supaya 'po' tidak ikut terbaca dari 'porsi' atau 'populer'."""
    return re.compile(r"\b(" + "|".join(phrases) + r")\b", re.I)


_GREETING_RE = re.compile(
    r"^(hi+|hai+|hei+|hey+|halo+|hello+|pagi|siang|sore|malam|"
    r"selamat\s+(pagi|siang|sore|malam)|ass?alamu'?alaikum|permisi)[\s!?.~,]*$",
    re.I,
)
_MARKET_INFO_RE = re.compile(
    r"\b(harga\s+pasar(an)?|harga\s+bahan(\s+baku)?|harga\s+jual\s+(pasaran|pasar|umum|kompetitor|saingan)|"
    r"pasaran|saingan|kompetitor|pesaing|toko\s+lain|"
    r"rekomendasi\s+(toko|pasar|pemasok|supplier|distributor)|"
    r"(toko|pasar|cari|info|daftar)\s+(pemasok|supplier|distributor|bahan\s+baku))\b",
    re.I,
)
_ADVICE_RE = _words(
    "saran", "tips", "strategi", "promo", "promosi", "tingkatkan", "meningkatkan", "marketing",
    "pemasaran", "harga jual", "hemat", "rugi", "untung",
)
_CLOSING_RE = _words("tutup buku", "closing", "tutup kas")
_AUDIT_RE = _words("audit", "anomali", "rekonsiliasi", "selisih", "stok fisik", "rekap", "janggal")
_RESTOCK_RE = _words(
    "restock", "restok", "belanja", "pesan bahan", "beli bahan", "pesanan pemasok", "po pemasok",
    "order pemasok", "ke pemasok", "ke supplier", "purchase order", "po",
)
_FORECAST_RE = _words("prediksi", "perkiraan", "proyeksi", "ramalan", "besok")
_STOCK_RE = _words("stok", "stock", "menipis", "bahan baku", "inventaris")
_MENU_RE = re.compile(
    r"\b(oleh\s*-?\s*oleh|oleh2|katalog|daftar\s+(menu|produk|makanan|minuman|kue|barang|dagangan)|"
    r"(menu|produk|makanan|minuman|kue|oleh2|oleh\s*-?\s*oleh)\s+(apa|aja|saja|yang\s+(ada|tersedia|dijual))|"
    r"apa\s+(aja|saja)\s+.*?(hafina|menu|produk|oleh2|oleh\s*-?\s*oleh|jual|tersedia)|"
    r"jual\s+apa)\b",
    re.I,
)
_SALES_RE = _words(
    "penjualan", "omzet", "omset", "transaksi", "laporan", "pendapatan", "terjual", "terlaris",
    "laris", "laku", "populer", "porsi",
)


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
    target_date = parse_target_date(command, business_date)

    days_m = _DAYS_RE.search(command)
    days = max(1, min(int(days_m.group(1)), 7)) if days_m else 1

    safety_m = _SAFETY_RE.search(command)
    safety_pct = float(safety_m.group(1)) if safety_m else float(default_safety_pct)

    has_tutup_buku = bool(_CLOSING_RE.search(command))
    has_audit = bool(_AUDIT_RE.search(command))
    has_restock = bool(_RESTOCK_RE.search(command))
    has_forecast = bool(_FORECAST_RE.search(command))
    has_sales = bool(_SALES_RE.search(command))
    has_stock = bool(_STOCK_RE.search(command))
    has_action = has_tutup_buku or has_audit or has_restock

    def simple(intent: str, steps: list[str], tool_calls: list[tuple[str, dict]]) -> dict:
        return {
            "intent": intent,
            "target_date": target_date,
            "days": days,
            "safety_pct": safety_pct,
            "steps": steps,
            "tool_calls": tool_calls,
        }

    if not has_action:
        if _MARKET_INFO_RE.search(command):
            return simple(
                "market_info",
                ["Menyusun informasi harga pasar, pemasok, dan pembanding usaha UMKM"],
                [],
            )
        if _ADVICE_RE.search(command):
            return simple("umkm_advice", ["Menyusun saran praktis pengembangan usaha UMKM"], [])
        if has_forecast:
            return simple(
                "forecast_only",
                [f"Perkirakan permintaan untuk {days} hari ke depan"],
                [("forecast_demand", {"days": days})],
            )
        if has_sales:
            return simple(
                "sales_only", [f"Rekap penjualan untuk {target_date}"], [("get_sales_summary", {"date": target_date})]
            )
        if _MENU_RE.search(command):
            return simple(
                "menu_only",
                ["Mengambil daftar oleh-oleh dan menu yang tersedia di Toko Hafina"],
                [("get_menu_catalog", {})],
            )
        if has_stock:
            return simple("stock_only", ["Periksa posisi stok bahan baku saat ini"], [("check_inventory", {})])
        if _GREETING_RE.fullmatch(command.strip()):
            return simple("greeting", ["Menyapa pemilik usaha"], [])
        return simple("help_capabilities", ["Menjelaskan kemampuan Asisten AI untuk operasional UMKM"], [])

    if has_tutup_buku and not has_restock:
        intent = "closing_only"
        steps = [
            f"Rekap penjualan untuk periode tutup buku ({target_date})",
            "Periksa catatan transaksi yang janggal",
            "Cocokkan pemakaian stok fisik dengan takaran resep",
            "Siapkan draf Tutup Buku Bulanan (1x per bulan)",
        ]
        tool_calls = [
            ("get_sales_summary", {"date": target_date}),
            ("detect_transaction_anomalies", {"date": target_date}),
            ("reconcile_stock", {"date": target_date}),
            ("propose_daily_closing", {"date": target_date}),
        ]
    elif has_tutup_buku and has_restock:
        intent = "full"
        steps = [
            f"Rekap penjualan untuk {target_date}",
            "Periksa catatan transaksi dan cocokkan stok fisik dengan resep",
            f"Perkirakan permintaan {days} hari ke depan dan cek bahan menipis",
            f"Hitung rencana belanja per pemasok (stok pengaman {int(safety_pct)}%)",
            "Siapkan draf Tutup Buku Bulanan dan Pesanan Belanja untuk persetujuan pemilik",
        ]
        tool_calls = [
            ("get_sales_summary", {"date": target_date}),
            ("detect_transaction_anomalies", {"date": target_date}),
            ("reconcile_stock", {"date": target_date}),
            ("forecast_demand", {"days": days}),
            ("check_inventory", {}),
            ("calculate_restock", {"safety_pct": safety_pct, "days": days}),
            ("propose_daily_closing", {"date": target_date}),
        ]
    elif has_restock and not has_audit:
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
    elif has_restock and has_audit:
        intent = "audit_and_restock"
        steps = [
            f"Rekap penjualan dan audit anomali transaksi untuk {target_date}",
            "Cocokkan pemakaian stok fisik dengan takaran resep",
            f"Perkirakan permintaan {days} hari ke depan dan hitung rencana belanja ({int(safety_pct)}%)",
            "Siapkan draf pesanan per pemasok untuk persetujuan pemilik",
        ]
        tool_calls = [
            ("get_sales_summary", {"date": target_date}),
            ("detect_transaction_anomalies", {"date": target_date}),
            ("reconcile_stock", {"date": target_date}),
            ("forecast_demand", {"days": days}),
            ("check_inventory", {}),
            ("calculate_restock", {"safety_pct": safety_pct, "days": days}),
        ]
    else:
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
        if "menyapa" in step_txt:
            return (
                "**Halo! Selamat datang di Asisten AI SiapStok.**\n"
                "Ada yang bisa saya bantu untuk operasional **Toko Hafina** hari ini?\n"
                "- **Cek penjualan & stok:** Tanya omzet hari ini, menu terlaris, daftar oleh-oleh yang tersedia, atau bahan yang menipis.\n"
                "- **Audit & rencana belanja:** Cek catatan transaksi janggal dan siapkan usulan restok.\n"
                "- **Riset pasar & pemasok:** Tanya kisaran harga pasar, rekomendasi pemasok bahan baku, atau info produk saingan.\n"
                "- **Tutup buku bulanan:** Ketik `Tutup buku bulan lalu` atau `Tutup buku <nama bulan>`."
            )
        if "harga pasar" in step_txt:
            return (
                "**Panduan Harga Pasar, Pemasok & Kompetitor**\n"
                "- **Cek harga pasar:** Bandingkan harga jual menu oleh-oleh khas Riau dan harga bahan baku utama (tepung, gula, santan, telur, durian, mangga kweni) secara berkala di pasar tradisional dan grosir.\n"
                "- **Kanal toko pemasok bahan baku:** Pasar grosir sembako lokal Pekanbaru, toko bahan kue & kemasan khusus, serta distributor langsung untuk komoditas segar (buah/kelapa/kopi).\n"
                "- **Memantau toko & produk saingan:** Perhatikan rentang harga per porsi/kotak, ukuran kemasan oleh-oleh, ulasan pelanggan, dan promo bundling kompetitor di sekitar lokasi usaha maupun online.\n\n"
                "Hubungkan **kunci API Groq** pada pengaturan Asisten AI agar estimasi kisaran harga, daftar rekomendasi pemasok, dan perbandingan kompetitor lebih spesifik."
            )
        if "saran" in step_txt:
            return (
                "**Saran Praktis untuk Usaha UMKM Anda**\n"
                "- **Paket Bundling Menu:** Gabungkan menu terlaris dengan minuman agar nilai belanja per pelanggan naik.\n"
                "- **Kontrol Bahan Baku:** Cek bahan yang cepat menipis setiap sore agar tidak kehabisan saat jam ramai.\n"
                "- **Catat Semua Transaksi Non-Tunai:** Pastikan setiap pembayaran QRIS dan transfer tercatat nominalnya.\n\n"
                "Hubungkan **kunci API Groq** pada pengaturan Asisten AI untuk diskusi strategi yang lebih mendalam."
            )
        return (
            "**Halo! Berikut hal yang bisa saya bantu untuk usaha Anda:**\n"
            "- **Audit Transaksi & Rekonsiliasi Stok:** Mengecek catatan transaksi janggal dan mencocokkan pemakaian bahan baku dengan resep.\n"
            "- **Prediksi & Rencana Belanja:** Memperkirakan kebutuhan menu besok dan menyusun draf pesanan ke pemasok.\n"
            "- **Tutup Buku Bulanan:** Merekap satu bulan penuh, 1 kali per bulan. Bulan berjalan dibuka mulai tanggal 25; untuk menutup bulan lalu ketik `tutup buku bulan lalu` atau nama bulannya.\n"
            "- **Riset Pasar & Konsultasi UMKM:** Informasi kisaran harga pasar, rekomendasi pemasok bahan baku, info produk saingan, serta saran promo dan omzet.\n\n"
            "Cukup ketik perintah yang Anda inginkan di kolom bawah ini!"
        )

    lines: list[str] = ["**Ringkasan Operasional**"]

    s = facts.get("get_sales_summary")
    if isinstance(s, dict) and "jumlah_transaksi" in s:
        lines.append(
            f"- **Penjualan ({s['tanggal_teks']}):** {s['jumlah_transaksi']} transaksi "
            f"({s['total_porsi']} porsi) dengan omzet tercatat **{s['omzet_tercatat_teks']}**."
        )
        if s.get("transaksi_nominal_kosong"):
            lines.append(
                f"- **Nominal Kosong:** {s['transaksi_nominal_kosong']} transaksi belum ada nominalnya. "
                f"Bila dihitung dengan harga normal, omzetnya menjadi {s['omzet_estimasi_teks']}."
            )
        if s.get("top_menu"):
            top = ", ".join(f"{m['produk']} ({m['porsi']} porsi)" for m in s["top_menu"])
            lines.append(f"- **Menu Terlaris:** {top}.")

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

    cat = facts.get("get_menu_catalog")
    if isinstance(cat, dict) and isinstance(cat.get("daftar_menu"), list):
        if len(facts) <= 2 and "get_sales_summary" not in facts:
            lines = [f"**Daftar Oleh-oleh & Menu Tersedia di Hafina ({cat['jumlah_menu']} produk)**"]
        else:
            lines.append(f"- **Menu Tersedia ({cat['jumlah_menu']} produk):**")
        for m in cat["daftar_menu"]:
            cap_note = f" · bahan cukup ±{m['kapasitas_bahan_porsi']} porsi" if m.get("kapasitas_bahan_porsi") is not None else ""
            lines.append(f"- **{m['nama']}** ({m['kategori']}) — {m['harga_teks']}{cap_note}")

    inv = facts.get("check_inventory")
    if isinstance(inv, dict) and "items" in inv:
        low = [f"{it['nama']} ({it['stok_saat_ini']} {it['satuan']})" for it in inv["items"] if it["status"] == "menipis"]
        lines.append(
            f"- **Stok Menipis ({len(low)} bahan):** {', '.join(low)}." if low else "- **Stok Bahan:** Semua bahan masih aman."
        )

    rs = facts.get("calculate_restock")
    if isinstance(rs, dict) and rs.get("total_belanja") == 0:
        lines.append("- **Rencana Belanja:** Tidak ada bahan yang perlu dipesan. Stok dan pesanan yang sedang jalan sudah cukup.")
    elif isinstance(rs, dict) and "total_belanja_teks" in rs:
        lines.append(
            f"- **Rencana Belanja:** {rs['jumlah_bahan_perlu_pesan']} bahan dari {rs['jumlah_pemasok']} pemasok "
            f"dengan estimasi total **{rs['total_belanja_teks']}**."
        )

    closing_res = facts.get("propose_daily_closing")
    if isinstance(closing_res, dict) and closing_res.get("status") in ("sudah_ditutup", "di_luar_jadwal"):
        lines[:0] = ["**Tutup Buku Ditolak**", f"- {closing_res.get('alasan')}", ""]
    elif isinstance(closing_res, dict) and closing_res.get("summary"):
        lines.append(f"- **{closing_res['title']}:** {closing_res['summary']}")

    lines.append("")
    if approvals:
        lines.append(
            f"**Langkah Berikutnya:** Terdapat **{len(approvals)} usulan** di bagian **Persetujuan**. "
            "Silakan tinjau, ubah jumlah bila perlu, lalu setujui atau tolak."
        )
    else:
        lines.append(f"**Selesai:** Pemeriksaan untuk {tanggal(date.fromisoformat(target_date))} sudah selesai.")

    return "\n".join(lines)
