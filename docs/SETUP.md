# Menjalankan OOTD

Gunakan Node.js 22 atau lebih baru. Salin `.env.example` ke `.env.local` dan isi publishable key dari Supabase Connect. Jangan menyimpan secret key di repository.

Jalankan `npm install`, `npm run typecheck`, `npm test`, `npm run build`, lalu `npm run dev`. Commit lockfile yang dihasilkan sebelum rilis.

Di Supabase Authentication > Users, buat akun admin dengan email yang ditentukan pemilik. Nonaktifkan public signup. Tetapkan `app_metadata.role` ke `admin` menggunakan admin API atau SQL Editor untuk UUID pengguna yang sudah diverifikasi, tanpa mengubah metadata lainnya. Masuk kembali untuk menyegarkan token. Jangan menggunakan user_metadata untuk otorisasi.

Rute `/adminlogin`, `/admin/ringkasan`. Periksa akses tanpa sesi, akun non-admin, login admin dan logout. Riwayat migrasi sudah tersedia di `supabase/migrations`. Jangan menerapkan ulang migrasi yang sudah tercatat di proyek remote.
