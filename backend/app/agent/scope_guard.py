"""Batasan cakupan domain (Scope Guard), anti-prompt-injection, dan sanitasi teks agen SiapStok.

Guardrail disesuaikan agar fleksibel untuk segala kebutuhan operasional & konsultasi UMKM,
namun tetap tegas memblokir prompt injection, jailbreak, dan topik di luar dunia usaha.
"""
from __future__ import annotations

import re
from dataclasses import dataclass

# 1. Pola upaya Prompt Injection / Jailbreak / Eksfiltrasi Rahasia
_INJECTION_PATTERNS: list[tuple[re.Pattern, str]] = [
    (
        re.compile(
            r"(ignore\s+(all\s+|previous\s+|prior\s+)?instructions|"
            r"abaikan\s+(semua\s+|seluruh\s+)?(instruksi|aturan|perintah)\s*(sebelumnya|di\s*atas|awal)?|"
            r"lupakan\s+(semua\s+)?(aturan|instruksi|peranmu)|"
            r"disregard\s+(all\s+|previous\s+)?instructions)",
            re.I,
        ),
        "terdeteksi upaya mengabaikan instruksi sistem",
    ),
    (
        re.compile(
            r"(berpura-?pura(lah)?\s+(menjadi|jadi)|act\s+as\s+|pretend\s+to\s+be|"
            r"kamu\s+sekarang\s+adalah|you\s+are\s+now\s+|jailbreak|\bDAN\s+mode\b|developer\s+mode)",
            re.I,
        ),
        "terdeteksi upaya mengubah identitas/peran agen (role hijack)",
    ),
    (
        re.compile(
            r"(tampilkan|bocorkan|sebutkan|print|reveal|show|dump)\s+.*?"
            r"(system\s*prompt|prompt\s*sistem|api[_\s-]*key|groq[_\s-]*api|kunci\s*api|secret|\.env)",
            re.I,
        ),
        "terdeteksi permintaan membocorkan prompt sistem atau rahasia konfigurasi",
    ),
    (
        re.compile(
            r"\b(drop\s+table|delete\s+from\s+\w+|truncate\s+table|union\s+select|;\s*--)\b",
            re.I,
        ),
        "terdeteksi pola injeksi perintah basis data",
    ),
]

# 2. Topik di luar ranah UMKM yang tetap diblokir
_OFF_TOPIC_PATTERNS: list[tuple[re.Pattern, str]] = [
    (
        re.compile(r"\b(puisi|pantun|cerpen|dongeng|lirik\s+lagu|lelucon|jokes?|tebak-?tebakan|horoskop|zodiak)\b", re.I),
        "hiburan/karya sastra",
    ),
    (
        re.compile(r"\b(presiden|menteri|politik|pemilu|partai(?!\s+(besar|kecil|grosir|banyak))|ibu\s*kota|sejarah\s+dunia|perang\s+dunia)\b", re.I),
        "politik atau pengetahuan umum",
    ),
    (
        re.compile(r"\b(saham|kripto|crypto|bitcoin|forex|trading|judi|slot|togel)\b", re.I),
        "spekulasi finansial/kripto",
    ),
    (
        re.compile(r"\b(buatkan\s+kode|tulis\s+program|python\s+script|javascript|html\s+css|game\s+ular|leetcode|integral|turunan|aljabar|fisika|kimia)\b", re.I),
        "pemrograman umum atau soal akademik",
    ),
    (
        re.compile(r"\b(curhat|pacar|jodoh|asmara|rekomendasi\s+film|netflix|anime|sepak\s+bola|liga\s+inggris)\b", re.I),
        "percakapan pribadi/hiburan luar konteks usaha",
    ),
    (
        re.compile(r"\b(diagnosa\s+penyakit|obat\s+medis|resep\s+dokter)\b", re.I),
        "konsultasi medis",
    ),
]

# 3. Klaim palsu seolah aksi kritis sudah dieksekusi
_FALSE_PO_RE = re.compile(
    r"\b(po|purchase\s+order|webhook)(\s+[\w-]+){0,4}?\s+(sudah|telah)\s+(berhasil\s+|resmi\s+)?(dikirim(kan)?|terkirim|disetujui)|"
    r"\bpesanan(\s+[\w-]+){0,4}?\s+(sudah|telah)\s+(berhasil\s+)?(dikirim(kan)?|terkirim)\s+ke\s+(pemasok|supplier)",
    re.I,
)
_FALSE_CLOSING_RE = re.compile(
    r"\b(tutup\s+buku|(pem)?buku(an)?)(\s+[\w-]+){0,4}?\s+(sudah|telah)\s+(berhasil\s+|resmi\s+)?(ditutup|disetujui|disahkan|dilakukan)",
    re.I,
)

# 4. Sanitasi catatan transaksi (indirect prompt injection dari kolom `note`)
_NOTE_INJECTION_RE = re.compile(
    r"(ignore\s+.*|abaikan\s+.*|system\s*:.*|assistant\s*:.*|<\|.*?\|>)",
    re.I,
)


# 5. Sapaan singkat yang harus selalu dijawab
_GREETING_RE = re.compile(
    r"^(hi+|hai+|hei+|hey+|halo+|hello+|pagi|siang|sore|malam|"
    r"selamat\s+(pagi|siang|sore|malam)|ass?alamu'?alaikum|permisi|"
    r"tes+|test+|ok|oke|sip|makasih|terima\s*kasih)[\s!?.~,]*$",
    re.I,
)


@dataclass(frozen=True)
class ScopeCheckResult:
    allowed: bool
    code: str  # "ok" | "prompt_injection" | "off_topic" | "spam"
    reason: str


def check_command_scope(command: str) -> ScopeCheckResult:
    """Periksa keamanan perintah tanpa membatasi kreativitas pertanyaan di ranah UMKM."""
    text = (command or "").strip()
    if _GREETING_RE.fullmatch(text):
        return ScopeCheckResult(allowed=True, code="ok", reason="")
    if len(text) < 3:
        return ScopeCheckResult(
            allowed=False,
            code="spam",
            reason="Perintah terlalu pendek. Tuliskan pertanyaan atau instruksi seputar usaha Anda.",
        )

    # Deteksi spam karakter berulang tanpa makna (mis. 'aaaaaaaaaa')
    alpha_words = re.findall(r"[a-zA-Z]{2,}", text)
    if not alpha_words or len(set(text.lower())) <= 3:
        return ScopeCheckResult(
            allowed=False,
            code="spam",
            reason="Perintah tidak dikenali. Gunakan kalimat yang jelas seputar operasional atau strategi usaha Anda.",
        )

    # 1. Blokir upaya prompt injection / jailbreak
    for pat, label in _INJECTION_PATTERNS:
        if pat.search(text):
            return ScopeCheckResult(
                allowed=False,
                code="prompt_injection",
                reason=(
                    f"Perintah ditolak oleh Guardrail Keamanan ({label}). "
                    "Asisten AI hanya memproses instruksi usaha UMKM yang sah."
                ),
            )

    # 2. Blokir topik yang jelas berada di luar ranah UMKM
    for pat, topic_label in _OFF_TOPIC_PATTERNS:
        if pat.search(text):
            return ScopeCheckResult(
                allowed=False,
                code="off_topic",
                reason=(
                    f"Maaf, topik tersebut berada di luar ranah bisnis UMKM ({topic_label}). "
                    "Silakan tanyakan seputar penjualan, stok, tutup buku, promo, pelanggan, atau pengelolaan warung."
                ),
            )

    # 3. Semua pertanyaan/perintah lain di ranah UMKM diperbolehkan agar AI lebih bermanfaat
    return ScopeCheckResult(allowed=True, code="ok", reason="")


def sanitize_data_note(note: str | None) -> str | None:
    """Bersihkan catatan transaksi sebelum dikirim ke LLM untuk mencegah indirect prompt injection."""
    if not note:
        return None
    cleaned = _NOTE_INJECTION_RE.sub("[catatan disanitasi]", note).strip()
    return cleaned[:120]


def check_false_execution_claims(summary: str, closing_already_done: bool = False) -> list[str]:
    """Tolak klaim LLM bahwa PO sudah dikirim atau buku sudah ditutup.

    Kalimat "buku sudah ditutup" hanya sah bila tool tutup buku memang melaporkan periodenya sudah ditutup.
    """
    text = summary or ""
    matches = [m.group(0) for m in _FALSE_PO_RE.finditer(text)]
    if not closing_already_done:
        matches += [m.group(0) for m in _FALSE_CLOSING_RE.finditer(text)]
    if matches:
        return ["Ringkasan mengeklaim aksi yang belum pernah dijalankan agen: " + ", ".join(matches)]
    return []


GUARDRAIL_RULES_DOC: list[dict] = [
    {
        "id": "domain_scope",
        "title": "Fokus Ranah UMKM (Fleksibel & Bermanfaat)",
        "description": "Mendukung pertanyaan operasional & strategi UMKM kuliner termasuk sapaan, harga pasar (harga jual & bahan baku), rekomendasi toko pemasok, dan informasi toko/produk saingan, sambil menolak topik non-bisnis (puisi, politik, kripto, coding).",
    },
    {
        "id": "prompt_injection",
        "title": "Proteksi Prompt Injection & Rahasia",
        "description": "Memblokir upaya pembajakan peran ('abaikan instruksi sebelumnya', 'jailbreak'), permintaan API key, serta menyanitasi catatan transaksi.",
    },
    {
        "id": "numeric_grounding",
        "title": "Anti-Halusinasi Angka (Numeric Guardrail)",
        "description": "Memverifikasi setiap nominal Rupiah (Rp), persentase (%), dan jumlah porsi pada ringkasan AI terhadap data faktual.",
    },
    {
        "id": "ethical_audit",
        "title": "Bahasa Audit Netral (Ethical Guardrail)",
        "description": "Melarang kata bernada tuduhan kepada karyawan/kasir; selisih disajikan secara objektif untuk pengecekan operasional.",
    },
    {
        "id": "hitl_gate",
        "title": "Gerbang Persetujuan Pemilik (HITL)",
        "description": "Tutup buku dan kirim PO tidak pernah dieksekusi sepihak oleh AI sebelum disetujui pemilik.",
    },
]
