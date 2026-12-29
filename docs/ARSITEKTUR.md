# Arsitektur Teknis SiapStok

Dokumen ini menjelaskan arsitektur sistem, alur kerja *Human-in-the-Loop (HITL)*, mekanisme *tool calling*, strategi *guardrail*, dan ketahanan *fallback* pada **SiapStok**.

---

## 1. Diagram Arsitektur Sistem

```mermaid
flowchart TD
    User["Pemilik UMKM (Browser React SPA)"]
    API["FastAPI Backend (/api/* + Static SPA)"]
    Runner["AgentRunner (Orkestrator Asinkron)"]
    LLM["Groq LLM Client (Tool Calling + Failover)"]
    Rules["Rule-Based Planner (Deterministic Fallback)"]
    Tools["9 Registered Tools (Pydantic Validated)"]
    ML["ML Forecasting (Random Forest Regressor)"]
    DB[("SQLite WAL (14 Tabel)")]
    HITL["Gerbang Persetujuan (HITL Approvals)"]
    Webhook["Webhook Dispatcher (HTTP POST + HMAC)"]
    Supplier["Pemasok / Mock Supplier Inbox"]

    User -->|"1. Perintah + Polling"| API
    API --> Runner
    Runner -->|"Mode LLM"| LLM
    Runner -->|"Fallback jika tanpa key / gagal"| Rules
    LLM -->|"Function Calling"| Tools
    Rules -->|"Langkah deterministik"| Tools
    Tools --> ML
    Tools --> DB
    Tools -->|"propose_daily_closing & propose_purchase_order"| HITL
    HITL --> DB
    User -->|"2. Tinjau / Edit / Setujui / Tolak"| API
    API -->|"Atomic UPDATE WHERE status='pending'"| HITL
    HITL -->|"Commit Tutup Buku & PO"| DB
    HITL -->|"Setelah disetujui"| Webhook
    Webhook -->|"POST JSON + X-SiapStok-Signature"| Supplier
    Supplier --> DB
```

---

## 2. Alur *Human-in-the-Loop (HITL)*

Semua aksi yang mengubah kondisi finansial atau berkomunikasi dengan pihak eksternal (*tutup buku harian* dan *pengiriman Purchase Order*) dipisahkan secara tegas menjadi fase **usulan (*propose*)** dan fase **eksekusi (*approve*)**.

```mermaid
sequenceDiagram
    actor Owner as Pemilik (Mbak Rara)
    participant UI as Frontend React
    participant API as FastAPI + AgentRunner
    participant LLM as Groq LLM / Rule Planner
    participant DB as SQLite
    participant Sup as Mock Supplier Webhook

    Owner->>UI: Kirim perintah "Tutup buku & siapkan restock"
    UI->>API: POST /api/runs
    API->>LLM: Mulai loop tool calling
    LLM->>API: create_plan(steps)
    API->>DB: Simpan plan_json & step 'plan'
    LLM->>API: get_sales_summary, detect_anomalies, reconcile_stock
    LLM->>API: forecast_demand (Random Forest), check_inventory, calculate_restock
    LLM->>API: propose_daily_closing & propose_purchase_order (S01, S02, S03)
    API->>DB: Insert approvals (status='pending') — BELUM ada PO/Closing
    API->>DB: Set agent_runs.status = 'awaiting_approval'
    UI-->>Owner: Tampilkan linimasa & 4 draf persetujuan

    Owner->>UI: Sunting qty PO S01, lalu klik Setujui & Kirim
    UI->>API: POST /api/approvals/{id}/approve
    API->>DB: Atomic UPDATE approvals SET status='edited' WHERE status='pending'
    API->>DB: INSERT purchase_orders (PO-0001)
    API->>Sup: HTTP POST /api/mock-supplier/webhook + HMAC
    Sup->>DB: Simpan di supplier_inbox
    Sup-->>API: 200 OK (received=true)
    API->>DB: Catat webhook_events & langkah di agent_steps
    API-->>UI: Kembalikan PO-0001 & status webhook 'sent'
```

---

## 3. Daftar 9 *Tool* Terdaftar

| No | Nama Tool | Kritis (HITL)? | Fungsi Utama |
|---|---|:---:|---|
| 1 | `create_plan` | Tidak | Menyimpan dekomposisi rencana langkah kerja agen secara eksplisit. |
| 2 | `get_sales_summary` | Tidak | Menghitung transaksi, porsi, omzet tercatat/estimasi, top 3 menu, kanal, dan pembanding 7 hari. |
| 3 | `detect_transaction_anomalies` | Tidak | Mendeteksi nominal kosong (`sedang`), selisih harga >15% (`tinggi`), duplikasi (`sedang`), dan pesanan besar (`rendah`). |
| 4 | `reconcile_stock` | Tidak | Membandingkan pemakaian fisik (`opening - closing`) terhadap pemakaian resep (toleransi ±5%). |
| 5 | `forecast_demand` | Tidak | Melatih dan menjalankan *Random Forest Regressor* (fallback *weighted moving average*) untuk 1–7 hari ke depan. |
| 6 | `check_inventory` | Tidak | Mengidentifikasi bahan baku berstatus `menipis` (`stock <= min_stock`) dan `aman`. |
| 7 | `calculate_restock` | Tidak | Menghitung `target = prediksi * (1 + safety_pct/100) + min_stock`, membulatkan ke kelipatan kemasan (`pack_size`), dan mengelompokkan per pemasok. |
| 8 | `propose_daily_closing` | **Ya** | Menyusun draf tutup buku dari fakta server ke tabel `approvals` (`pending`). |
| 9 | `propose_purchase_order` | **Ya** | Menyusun draf PO satu pemasok dari hitungan server ke tabel `approvals` (`pending`). |

---

## 4. Strategi *Guardrails*, Keamanan, dan Ketahanan

1. **Otoritas Angka di Server (*Server-Authoritative Payloads*):** Meskipun LLM memicu `propose_daily_closing` dan `propose_purchase_order`, seluruh nominal, harga satuan, dan total dihitung ulang langsung dari basis data oleh server — LLM tidak bisa memanipulasi harga atau total belanja.
2. ***Numeric Guardrail*:** Ringkasan akhir LLM diperiksa melalui `guardrails.check_output()` untuk memastikan setiap nominal `Rp`, persen `%`, dan hitungan porsi/transaksi didukung angka aktual pada hasil *tool*. Jika gagal, agen diberi 1 kali kesempatan revisi; jika masih gagal, sistem memakai ringkasan deterministik terverifikasi.
3. ***Ethical Guardrail*:** Ringkasan dan temuan audit diperiksa terhadap pola kata bernada tuduhan (mis. *mencuri*, *curang*, *korupsi*, *gelapkan*) agar setiap selisih stok selalu disajikan secara objektif untuk pemeriksaan operasional.
4. **Atomisitas Persetujuan:** Keputusan setujui/tolak memakai `UPDATE approvals ... WHERE id = ? AND status = 'pending'` sehingga klik ganda atau permintaan bersamaan tidak akan pernah memicu pengiriman PO ganda (mengembalikan HTTP `409 Conflict`).
5. **Failover Model & *Mid-Run Fallback*:** `ModelManager` menyegarkan daftar model aktif Groq dari `/models`, menandai model yang pensiun (*404/decommissioned*), mengistirahatkan model yang terkena batas laju (*429 cooldown*), dan jika semua model gagal di tengah jalan, `AgentRunner` beralih mulus ke `mode="llm+rules"` sambil melewati *tool* yang sudah selesai dijalankan.
