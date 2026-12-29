# Hafina × SiapStok (v2)

Aplikasi kasir dan agen AI operasional untuk UMKM kuliner. Agen membaca transaksi, memeriksa kejanggalan, memprediksi permintaan, lalu mengusulkan belanja bahan dan tutup buku. Pemilik yang memutuskan. Seluruh data adalah data simulasi.

Perubahan tiap versi ada di [CHANGELOG.md](CHANGELOG.md).

## Prasyarat

- Python 3.10 atau lebih baru
- Node.js 20.19 atau lebih baru
- Kunci Groq (opsional). Tanpa kunci, agen memakai mode perencana aturan.

## Memasang

```bash
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate    macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt

cd ../frontend-app
npm install
```

Bila memakai Groq, salin `backend/.env.example` menjadi `backend/.env` lalu isi `GROQ_API_KEY`, atau masukkan kuncinya lewat tombol `?` di halaman Asisten AI.

## Menjalankan

Butuh dua terminal.

Terminal 1, dari folder `backend` dengan `.venv` aktif:

```bash
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

Terminal 2, dari folder `frontend-app`:

```bash
npm run dev
```

Buka `http://localhost:5173`.

## Akun demo

| Peran | Email | Kata sandi |
| :--- | :--- | :--- |
| Pemilik | `pemilik@demo.com` | `123456` |
| Karyawan | `karyawan@demo.com` | `123456` |
| Admin (PIN `123456`) | `admin@demo.com` | `123456` |

Contoh perintah di Asisten AI: `apa saja yang bisa kamu lakukan untuk membantu saya?`

## Pengujian

```bash
cd backend
pip install -r requirements-dev.txt
python -m pytest
```

## Batasan versi ini

Hak akses masih diperiksa di browser dan API kasir (3001) belum punya autentikasi, jadi jangan dibuka ke internet. Hal ini diperbaiki di v7.
