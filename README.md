# Hafina × SiapStok

Aplikasi kasir dan agen AI operasional untuk UMKM kuliner. Agen membaca transaksi, mencari kejanggalan, memprediksi permintaan, lalu menyusun usulan belanja bahan dan tutup buku. Pemilik yang memutuskan: tidak ada pesanan yang terkirim atau buku yang ditutup tanpa persetujuannya.

- **Studi kasus:** Toko Hafina, kuliner dan oleh-oleh khas Melayu Riau, Pekanbaru. Seluruh transaksi, pemasok, dan akun adalah data sintetis.
- **Aplikasi berjalan:** _isi URL deployment_
- **Video demo:** _isi URL YouTube atau Google Drive_

## Fitur Utama

1. **Kasir & Promo.** Karyawan membuat pesanan tunai, QRIS, atau transfer. Harga, total, potongan promo satuan/bundling, serta uang diterima & kembalian dihitung dan divalidasi server.
2. **Stok Produk & Resep Dapur.** Penambahan stok produk tidak boleh melebihi kapasitas bahan baku dan otomatis memotong bahan sesuai resep (`POST /api/production`). Stok produk hanya berkurang melalui penjualan kasir. Tersedia pencatatan bahan rusak/kecelakaan kerja (`POST /api/ingredients/{id}/deduct`) serta input resep & bahan baku baru otomatis saat menambah produk (`POST /api/menus`).
3. **Agen AI dengan 10 *tool*.** Agen memecah perintah menjadi langkah kerja: rekap penjualan, deteksi anomali, rekonsiliasi stok, prediksi, hitung belanja, katalog oleh-oleh/menu aktif (`get_menu_catalog`), lalu mengajukan usulan. Mendukung pula riset harga pasar, rekomendasi pemasok, dan pembanding kompetitor.
4. **Gerbang persetujuan (*human-in-the-loop*).** *Purchase Order* dan tutup buku menunggu keputusan Pemilik. Jumlah pesanan bisa diubah, disetujui, atau ditolak dengan alasan.
5. **Prediksi 30 hari.** *Random Forest* dilatih dari riwayat penjualan. Galat yang ditampilkan diukur pada 14 hari terakhir yang tidak ikut dilatih.
6. **Tutup buku bulanan.** Merekap satu bulan penuh, satu kali per bulan. Tanpa menyebut bulan berarti bulan berjalan (dibuka mulai tanggal 25); untuk menutup bulan lalu sebut nama bulannya atau `"bulan lalu"`. Bulan yang lebih lama dari bulan lalu tidak dapat ditutup lagi.

## Teknologi

| Lapisan | Teknologi |
| :--- | :--- |
| Antarmuka | React 19, Vite 7, JavaScript, CSS |
| Gateway | Node.js 22 (sesi, hak akses, data kasir, berkas web) |
| Agen dan analitik | Python, FastAPI, Pydantic 2, scikit-learn, pandas |
| Model bahasa | Groq API (*function calling*), dengan perencana aturan sebagai cadangan |
| Penyimpanan | SQLite (agen) dan berkas JSON (kasir) |

Rincian alur dan keputusan teknis ada di [docs/ARSITEKTUR.md](docs/ARSITEKTUR.md).

## Prasyarat

- Node.js 20.19 atau lebih baru
- Python 3.10 atau lebih baru
- Kunci Groq (opsional). Tanpa kunci, agen memakai mode perencana aturan.

## *Environment Variables*

Salin `backend/.env.example` menjadi `backend/.env`. Di server, isi lewat pengaturan *environment* hosting.

| Nama | Wajib | Kegunaan |
| :--- | :---: | :--- |
| `GROQ_API_KEY` | Tidak | Mengaktifkan mode LLM |
| `BUSINESS_DATE` | Tidak | Mengunci tanggal simulasi (mode demo), misalnya `2027-01-08`. Kosong berarti tanggal hari ini |
| `LLM_CONFIG_LOCKED` | Server publik | `true` agar kunci API tidak bisa diganti dari aplikasi |
| `MAX_RUNS_PER_HOUR` | Tidak | Batas perintah agen per jam (bawaan 30) |
| `SESSION_SECRET` | Server publik | Kunci tanda tangan sesi. Kosong berarti pengguna harus masuk lagi setiap server dimulai ulang |
| `PORT` | Tidak | Port publik saat `npm start` (bawaan 3000) |

## Menjalankan di Komputer

Pasang sekali:

```bash
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate    macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt

cd ../frontend-app
npm install
```

Mode pengembangan, buka `http://localhost:5173`:

```bash
npm run dev
```

Mode *production*, buka `http://localhost:3000`:

```bash
npm run build
npm start
```

## Akun Demo

Tidak perlu email atau kata sandi. Klik salah satu tombol di halaman depan:

- **Masuk sebagai Pemilik:** dasbor, keuangan, produk, promo, resep & bahan baku, agen AI, dan persetujuan
- **Masuk sebagai Karyawan:** kasir, promo aktif, dan riwayat pesanan

Akun yang dibekukan atau dihapus saat pengujian pulih sendiri ketika tombolnya diklik lagi. Tombol **Reset Demo** di halaman Asisten AI mengembalikan semua data ke awal, termasuk milik penguji lain yang sedang membuka aplikasi.

## Contoh Pemakaian

Masuk sebagai Pemilik, buka **Asisten AI**, klik **Reset Demo**, lalu buka **Agen AI**. Tabel ini memakai `BUSINESS_DATE=2027-01-08`.

| No | Perintah | Hasil |
| :---: | :--- | :--- |
| 1 | `Berapa porsi terjual hari ini?` | Rekap penjualan, tanpa usulan apa pun |
| 2 | `Siapkan rencana restock besok` | Tiga usulan *Purchase Order* menunggu persetujuan |
| 3 | `Tutup buku Januari 2027` | Ditolak: periode masih berjalan |
| 4 | `Tutup buku Desember 2026` | Usulan tutup buku satu bulan penuh |
| 5 | Setujui nomor 4, lalu ulangi perintahnya | Ditolak: bulan itu sudah ditutup |

## Pengujian

```bash
cd backend && pip install -r requirements-dev.txt && python -m pytest
cd frontend-app && npm test
```

## *Deployment*

`Dockerfile` menghasilkan satu *image* dengan satu port publik. `render.yaml` menyiapkan layanan di Render: hubungkan repositori, lalu isi `GROQ_API_KEY` di dashboard. Status kesiapan server ada di `/healthz`.

Pada hosting tanpa penyimpanan permanen, data kembali ke awal setiap server dimulai ulang. Dengan `BUSINESS_DATE` terkunci, data awalnya selalu sama.

## Struktur Proyek

```text
├── backend/
│   ├── app/agent/        # Orkestrator agen, tool, perencana aturan, guardrail, persetujuan
│   ├── app/domain/       # Penjualan, anomali, stok, belanja, tutup buku
│   ├── app/llm/          # Klien Groq dan pemilihan model
│   └── tests/
├── frontend-app/
│   ├── server/           # Gateway: sesi, hak akses, data kasir
│   ├── src/templates/    # Halaman masuk, Pemilik, dan Karyawan
│   ├── *.js              # Logika tiap halaman
│   ├── seed/             # Data awal demo
│   └── tests/
├── docs/
├── Dockerfile
└── render.yaml
```

## Tim

| Nama | Peran |
| :--- | :--- |
| Ahmad Habibie Suzanta | Backend (FastAPI, SQLite, agen AI, dan persetujuan) |
| Athaya Nabil Putra Halby | QA dan *deployment* |
| Desfiko Nyoraa Zacky | Dokumentasi dan aset |
| Muhammad Nabil Nadif | Frontend (antarmuka dan integrasi web kasir) |

## Lisensi dan Atribusi

Kode berlisensi [MIT](LICENSE). Pustaka utama: React dan Vite (MIT), FastAPI dan Pydantic (MIT), Uvicorn dan HTTPX (BSD-3-Clause), scikit-learn, pandas, dan NumPy (BSD-3-Clause). Modul dari proyek sebelumnya dan pemakaian alat AI dijelaskan di [docs/DEKLARASI_MODUL.md](docs/DEKLARASI_MODUL.md).
