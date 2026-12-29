# Riwayat Perubahan

Catatan: v1 s.d. v6 direkonstruksi pada 29 Desember 2026 dari versi awal dan versi terkini proyek.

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
