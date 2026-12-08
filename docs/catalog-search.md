# Pencarian etalase — teks saja

Pengunjung mengetik nama atau deskripsi produk, lalu tekan Cari atau Enter untuk pemeringkatan cerdas. Pencarian lokal tetap tersedia ketika Gemini atau indeks tidak tersedia. Harga maksimum eksplisit seperti “di bawah Rp300 ribu” diperiksa dari data katalog.

Pencarian foto dihentikan: tidak ada pemilih gambar, pengiriman gambar pengunjung, pengambilan foto katalog untuk embedding, maupun pemanggilan model gambar pada Edge Function baru. Endpoint menolak field image sebelum reservasi kuota. Privasi publik diperbarui. Migrasi historis tetap dipertahankan untuk reproduksi skema; migrasi maju menghapus kolom embedding foto, indeks, pengaturan dan kuota foto. Argumen RPC lama dipertahankan sementara untuk kompatibilitas rolling deployment, tetapi menolak permintaan foto. Pengindeks baru menyimpan vector teks saja.

Deploy Edge Function `ootd-search` dan frontend dari commit yang sudah lulus CI. Verifikasi endpoint teks, penolakan payload gambar, dan indeks teks pada produksi secara terpisah. Jangan mengaktifkan kembali pencarian foto.
