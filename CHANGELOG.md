# Riwayat Perubahan

Catatan: v1 s.d. v6 direkonstruksi pada 29 Desember 2026 dari versi awal dan versi terkini proyek.

## v7 · Audit menyeluruh

1. **Audit sistem.** Gateway Node.js dengan sesi dan hak akses di server, data kasir dan agen disatukan, masuk lewat tombol peran, berkas deployment, dan tes regresi.
2. **Komentar dibersihkan.** Tersisa komentar penanda awal bagian kode.
3. **Bahasa dirapikan.** Istilah dan kalimat di antarmuka, jawaban agen, dan dokumen diseragamkan.

Perubahan di luar daftar yang masuk ke versi ini:

- Promo harga satuan dan paket bundling
- Resep, produksi, restok, dan pencatatan bahan rusak
- Tool agen ke-10: katalog menu (`get_menu_catalog`)
- Konfirmasi barang PO diterima, stok bertambah
- Laporan penjualan dalam format Excel
- Animasi gulir dan tampilan pemuatan

## v6 · Agen lebih luas dan tanggal berjalan

1. **Agen AI di ponsel.** Jendela lebih pendek, header ringkas, dan tidak menutupi halaman.
2. **Harga pasar.** Agen boleh menjawab kisaran harga jual dan harga bahan baku sebagai estimasi umum.
3. **Tanggal mengikuti hari ini.** Backend dan halaman berganti hari sendiri. Data hari baru ditambahkan tanpa menghapus riwayat.
4. **Pemasok dan produk saingan.** Agen dapat merekomendasikan tempat membeli bahan dan membahas kompetitor.
5. **Label "fiktif" dihapus.** Dari nama toko, pemasok, kontak, dan dokumen.
6. **"hai" direspons.** Sapaan singkat tidak lagi ditolak sebagai spam.
7. **Tutup buku menurut nama bulan.** Tanpa nama bulan berarti bulan berjalan. Bulan lalu harus disebut ("tutup buku Desember" atau "bulan lalu"). Dua bulan lalu atau lebih ditolak.

## v5 · Satu perintah dan tutup buku bulanan

1. **npm run dev menyalakan semuanya.** Backend AI, API kasir, dan Vite berjalan dari satu perintah dan berhenti bersama.
2. **Halaman Tentang diperbaiki.** Isi disusun ulang: masalah, solusi, dampak, alur kerja, teknologi, dan tim.
3. **Tutup buku akhir bulan.** Tutup buku menjadi bulanan, satu kali per bulan, dan hanya dibuka tanggal 25 s.d. 31. Audit atau restock tidak lagi ikut mengajukan tutup buku.

## v4 · Admin dilebur dan keuangan dirapikan

1. **Role Admin digabung ke Pemilik.** Halaman dan PIN Admin dihapus. Verifikasi, edit, pembekuan, dan reset sandi pindah ke menu Karyawan. Akun Admin lama otomatis menjadi Pemilik.
2. **Tentang di Pengaturan.** Halaman Tentang menjadi tab di Pengaturan.
3. **Pengecekan backend.** /api/health memeriksa isi basis data, perintah agen yang terputus tidak lagi mengunci sistem, dan klaim palsu dari LLM diblokir juga saat tidak ada usulan.
4. **Aktivitas keuangan per metode.** Tunai, QRIS, dan Transfer dipisah, lengkap dengan filter dan subtotal.
5. **Leaderboard tanpa email.** Hanya inisial dan nama karyawan.
6. **Jarak menu pembayaran.** Kartu QRIS dan Rekening diberi jarak lebih lega.
7. **Hover ringkasan pembayaran.** Potongan diagram menampilkan jumlah pesanan dan total saat disorot.
8. **Warna subjudul.** Cokelat tua #4A4644 dan abu tua #5C534E.
9. **Konfirmasi keluar.** Memakai jendela aplikasi, bukan dialog browser.

## v3 · Interaksi lebih halus

1. **Posisi tombol persetujuan.** Tombol Setujui dan Tolak dipindah ke kiri, sebelum kolom catatan.
2. **Jendela Agen AI bisa digerakkan.** Geser lewat header, ubah ukuran dari tepi, dan tombol untuk mengembalikan posisi awal.
3. **Menu menutup dengan halus.** Penutupan menu memakai animasi, sebelumnya langsung hilang.
4. **Animasi halaman masuk.** Diorama Balai Adat Melayu Riau dengan mode siang dan malam.
5. **Halaman Tentang.** Menu baru untuk Pemilik dan Karyawan.

## v2 · Anti-spam dan tema baru

1. **Anti-spam persetujuan.** Usulan yang sama tidak dibuat dua kali selama masih menunggu. Tutup buku harian hanya bisa satu kali per hari.
2. **Verifikasi tutup buku.** Menyetujui tutup buku memunculkan jendela verifikasi lebih dulu.
3. **Guardrail lebih terarah.** Pertanyaan seperti "apa saja yang bisa kamu lakukan" dijawab dengan daftar kemampuan, bukan ringkasan hari ini.
4. **Log minimalis.** Satu baris per perintah. Detail terbuka saat baris diketuk.
5. **Jendela penolakan.** Alasan penolakan diisi di jendela aplikasi, bukan dialog bawaan browser.
6. **Semua data lokal.** SQLite dan JSON lokal. Logo, QRIS, dan gambar halaman masuk juga tidak lagi diambil dari server luar.
7. **Tema baru Hafina.** Gaya neobrutalist Melayu Riau, menu melingkar, dan data menu oleh-oleh Riau.

## v1 · Dasar Agen AI satu halaman

1. **Guardrail lebih longgar.** Semua pertanyaan seputar UMKM dijawab. Yang ditolak hanya topik di luar usaha, prompt injection, dan permintaan rahasia.
2. **Asisten AI jadi satu halaman.** Ringkasan, Persetujuan, Stok & Webhook, dan Log digabung. Agen AI dibuka dari tombol mengambang dan tampil sebagai panel di kanan.
3. **Log tindakan AI.** Rencana dan langkah agen tidak lagi tampil di jendela percakapan, tetapi tercatat di bagian Log.
4. **Bahasa mudah dipahami.** Jawaban agen tidak memuat nama tabel, kode ID, atau JSON, dan ditulis dengan judul serta poin.
