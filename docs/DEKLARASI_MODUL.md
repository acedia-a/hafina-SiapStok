# Deklarasi Penggunaan Ulang Modul & Pembaruan (Originality Statement Support)

Dokumen ini disusun secara transparan untuk mendampingi **Proposal** dan **Surat Pernyataan Orisinalitas** pada **Tech League 2026: Software Development (GDGoC IPB University)**.

**SiapStok** dikembangkan dengan mengadaptasi sebagian kecil modul utilitas dan peramalan dari proyek *Capstone* tim sebelumnya (aplikasi kasir & *insight* statis), lalu membangun ulang secara menyeluruh arsitektur **Agentic AI**, **Tool Calling**, **Human-in-the-Loop (HITL)**, **rekonsiliasi multi-bahan**, **eksekusi *webhook* pemasok**, **data sintetis fiktif**, serta **antarmuka web React Vite baru**.

---

## 1. Modul yang Digunakan Ulang / Diadaptasi dari Proyek Sebelumnya

| Berkas di `siapstok` | Status | Perubahan / Penyesuaian yang Dilakukan |
|---|---|---|
| `backend/app/formatting.py` | Dipakai ulang | Tetap digunakan untuk pemformatan Rupiah (`rp`), persentase (`pct`), dan tanggal Indonesia. |
| `backend/app/guardrails.py` | Dipakai ulang | Tetap digunakan untuk memverifikasi angka (`Rp`, `%`, jumlah) pada ringkasan akhir LLM agar bebas halusinasi. |
| `backend/app/forecasting.py` | Dipakai ulang | Model *Random Forest Regressor* & *fallback weighted average* dipakai kembali sebagai mesin di balik *tool* `forecast_demand`. |
| `backend/app/model_evaluation.py` | Diadaptasi ringan | Menghapus ketergantungan pada data mitra lama (`DEFAULT_MENU` → `FORECAST_MENU`) dan membersihkan catatan lama. |
| `backend/app/llm/model_manager.py` | Dipakai ulang | Tetap digunakan untuk pemilihan otomatis model aktif Groq, *caching* disk, dan *cooldown* saat *rate limit*. |
| `backend/app/llm/client.py` | Diperluas signifikan | Menambahkan metode `chat_with_tools()` untuk *OpenAI-compatible function calling* tanpa `response_format` serta merapikan `_request()`. |
| `backend/tests/test_model_evaluation.py` | Diadaptasi ringan | Disesuaikan dengan kamus menu fiktif `FORECAST_MENU` (*Nasi Ayam Bawang*). |

---

## 2. Modul yang 100% Baru Dibangun Khusus untuk SiapStok (Tech League 2026)

| Komponen / Berkas | Deskripsi Kontribusi Baru |
|---|---|
| `backend/app/config.py` | Konfigurasi *immutable* baru untuk SQLite, *webhook*, *rate limit*, *safety stock*, dan profil usaha fiktif. |
| `backend/app/db.py` | Lapisan basis data SQLite (*WAL mode*) dengan **14 tabel baru** (master resep, transaksi, stok, jejak agen, antrean HITL, PO, tutup buku, log *webhook*, dan kotak masuk pemasok). |
| `backend/app/seed.py` | *Seeder* 100% deterministik (`seed=2026`) untuk **Warung Ayam Bawang Mbak Rara (fiktif)** selama 60 hari beserta 4 jenis anomali terencana dan skenario rekonsiliasi stok. |
| `backend/app/domain/sales.py` | Analitik penjualan harian lengkap (omzet tercatat vs estimasi, top 3 menu, kanal, metode bayar, pembanding 7 hari). |
| `backend/app/domain/anomalies.py` | Detektor 4 kategori anomali transaksi (`missing_amount`, `price_mismatch`, `duplicate`, `qty_outlier`) dengan bahasa audit netral. |
| `backend/app/domain/reconciliation.py` | Rekonsiliasi stok multi-bahan (7 bahan baku terhadap tabel resep) dengan toleransi ±5%. |
| `backend/app/domain/inventory.py` | Pemeriksaan status inventaris bahan baku (`aman` vs `menipis`). |
| `backend/app/domain/restock.py` | Perhitungan *restock* otomatis berbasis prediksi ML + proporsi menu 14 hari + *safety stock* + pembulatan kelipatan kemasan per pemasok. |
| `backend/app/llm/verifier.py` | Verifikator koneksi langsung ke Groq API (`/models` + uji inferensi), penyensor kunci (`gsk_••••`), serta penerapan kunci runtime & `.env` tanpa *restart*. |
| `backend/app/agent/scope_guard.py` | Pelindung cakupan domain UMKM (anti-ngelantur), detektor *prompt injection* / *jailbreak*, sanitasi catatan transaksi, dan pencegah klaim eksekusi palsu sebelum HITL. |
| `backend/app/agent/tools.py` | Registrasi **9 *tool* agen** tervalidasi Pydantic dengan pemisahan aksi kritis ke antrean persetujuan HITL. |
| `backend/app/agent/planner.py` | Perencana deterministik berbasis aturan (*rule-based fallback*) agar aplikasi tetap bekerja penuh tanpa kunci API atau saat LLM gangguan. |
| `backend/app/agent/prompts.py` | *System prompt* agen Bahasa Indonesia dengan aturan dekomposisi rencana, anti-halusinasi, etika audit, dan ketahanan *prompt injection*. |
| `backend/app/agent/runner.py` | Orkestrator agen asinkron (*multi-turn tool calling*, *guardrail* angka + etika, *mid-run fallback* `llm+rules`, *rate limit*, dan pencatatan linimasa). |
| `backend/app/agent/approvals.py` | Eksekutor atomik Gerbang Persetujuan HITL (*Edit qty/catatan*, *Approve*, *Reject* dengan alasan, dan pengiriman ulang PO). |
| `backend/app/agent/webhook.py` | Pengirim *HTTP POST webhook* untuk *Purchase Order* dengan penandatanganan *HMAC-SHA256* dan pencatatan riwayat. |
| `backend/app/main.py` | Aplikasi FastAPI baru dengan 18 endpoint `/api/*`, *mock supplier webhook receiver*, serta penyajian SPA statis satu URL. |
| `frontend/*` (seluruh direktori) | Antarmuka web **React 19 + Vite** baru sepenuhnya (5 halaman, 7 komponen, responsif, linimasa *live*, kartu persetujuan HITL interaktif, dan kotak masuk pemasok). |
| `backend/tests/conftest.py`, `test_domain.py`, `test_agent_rules.py`, `test_agent_llm.py`, `test_llm_client.py` | Rangkaian uji unit & integrasi baru yang menguji domain, alur agen, *mock* LLM Groq, *guardrail*, dan *webhook*. |
| `Dockerfile`, `render.yaml`, `README.md`, `docs/*` | Konfigurasi *container* multi-tahap, *deployment* Render, dan dokumentasi lengkap. |

---

## 3. Penegasan Privasi & Data Sintetis

- **0% data asli mitra** dari proyek sebelumnya dibawa ke dalam `siapstok`. Berkas Excel rekap penjualan lama, nama mitra lama, maupun kredensial/URL Supabase lama **tidak disalin dan tidak digunakan**.
- Seluruh data pada aplikasi ini dibangkitkan secara sintetis oleh `backend/app/seed.py`.
