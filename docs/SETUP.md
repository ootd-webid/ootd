# Menjalankan OOTD

Gunakan Node.js 22+, salin .env.example ke .env.local dan isi publishable key dari Supabase Connect. Isi OOTD_ADMIN_EMAIL setelah pemilik mengonfirmasi, SUPABASE_SECRET_KEY dan LOGIN_RATE_LIMIT_SECRET (random minimal 32 karakter). Jangan commit secret.

Jalankan npm ci, npm run typecheck, npm test, npm run build, lalu npm run dev (atau npm start untuk production build). CI menggunakan lockfile wajib.

Buat akun admin melalui Supabase Authentication setelah konfirmasi pemilik, gunakan trusted app_metadata.role=admin; nonaktifkan public signup dan atur native Auth limits. Lihat docs/P0-B.md untuk provisioning. Jangan menggunakan user_metadata untuk otorisasi. Uji login/logout nyata setelah hosting dikonfigurasi.

Halaman publik / memiliki ISR 300 detik; data dibaca tanpa session admin. Setelah fitur tulis produk/kategori/pengaturan tersedia, invalidasi tag storefront dan path /. Admin /adminlogin dan /admin/ringkasan tidak boleh di-cache. Empat migrasi remote sudah tercatat; jangan diterapkan ulang.

Tema terang/gelap mengikuti pilihan manual dan tidak mengikuti tema sistem. Uji pada 360, 768, 1280 piksel, keyboard, reduced motion dan kedua tema.
