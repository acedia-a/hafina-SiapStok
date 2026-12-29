# Web Kasir dan Gateway

Cara memasang dan menjalankan ada di [README utama](../README.md). Berkas ini menjelaskan isi folder.

| Berkas | Isi |
| :--- | :--- |
| `api-server.js`, `server/` | Gateway: sesi, hak akses, data kasir, penghubung ke backend AI, dan berkas web |
| `dev.js` | Menjalankan backend, gateway, dan Vite untuk pengembangan |
| `start.js` | Menjalankan backend dan gateway di satu port untuk *production* |
| `auth.js` | Sesi di browser dan tanggal bisnis |
| `data-sync.js` | Sinkronisasi halaman dengan gateway |
| `script.js` | Halaman masuk |
| `app.js`, `settings.js` | Kerangka halaman dan pengaturan |
| `karyawan.js` | Kasir dan riwayat pesanan |
| `pemilik.js` | Ringkasan, prediksi, produk, keuangan, dan akun |
| `ai-assistant.js` | Halaman Asisten AI |
| `seed/demo-store.json` | Produk dan akun awal demo |

## Hak akses

| Aksi | Karyawan | Pemilik |
| :--- | :---: | :---: |
| Membuat pesanan | Ya | Tidak |
| Melihat transaksi | Miliknya sendiri | Semua |
| Meminta hapus pesanan | Ya | Tidak |
| Menyetujui hapus pesanan | Tidak | Ya |
| Mengubah produk, promo (satuan/bundling), produksi & bahan baku, keuangan, dan akun | Tidak | Ya |
| Menyetujui permintaan perubahan akun / lupa sandi | Tidak | Ya |
| Memakai agen AI, menyetujui PO dan tutup buku | Tidak | Ya |

Aturan ini diperiksa di `server/app.js`, bukan hanya disembunyikan di tampilan.

## Membuka dari perangkat lain di jaringan lokal

```bash
npm run setup-https -- 192.168.1.10
npm run dev
```

Ganti alamatnya dengan IP komputer server, pasang `certs/lan-ca.crt` di perangkat lain, lalu buka `https://192.168.1.10:5173`. Jangan membagikan berkas `.key`.
