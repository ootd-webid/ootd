# OOTD — ootd.web.id

Etalase kurasi fashion dan outfit set yang mengarahkan pengunjung ke marketplace melalui tautan afiliasi. Next.js App Router, React, TypeScript, Supabase (Postgres, Auth dan Storage).

## Menjalankan lokal

1. Gunakan Node.js 22 atau lebih baru dan npm.
2. Jalankan `npm ci`.
3. Salin `.env.example` ke `.env.local` lalu isi konfigurasi yang sah. Jangan commit file rahasia.
4. Jalankan `npm run dev`, buka http://localhost:3000.
5. Jalankan `npm run typecheck`, `npm test`, `npm run audit` dan `npm run build`.

## Konfigurasi produksi

- NEXT_PUBLIC_SUPABASE_URL dan NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: endpoint dan kunci publik proyek.
- SUPABASE_SECRET_KEY: hanya server; diperlukan untuk foto publik bertanda tangan, limiter dan statistik.
- OOTD_ADMIN_EMAIL: alamat pemilik yang telah diverifikasi.
- LOGIN_RATE_LIMIT_SECRET: rahasia acak berentropi tinggi khusus proyek.
- OOTD_TRUSTED_IP_HEADER: hanya header yang ditimpa oleh reverse proxy tepercaya; kosong berarti pelacakan dinonaktifkan.
- Auth: buat akun pemilik melalui prosedur aman, beri app_metadata role admin, aktifkan TOTP. Semua rute admin memerlukan AAL2. Jangan gunakan user_metadata untuk otorisasi.

## Deploy dan pemulihan

GitHub menyimpan kode dan menjalankan CI. Supabase menyimpan data, autentikasi dan foto. Aplikasi membutuhkan runtime Next.js di hosting yang mendukung server actions, SSR, ISR dan route handlers; GitHub Pages statis saja tidak cukup. Setelah hosting dikonfigurasi, arahkan DNS IDwebhost ke target yang diberikan hosting dan verifikasi HTTPS. Jangan mengubah DNS sebelum target aktif.

Migrasi di supabase/migrations harus sesuai riwayat proyek Supabase; jangan jalankan ulang migrasi tercatat. Periksa pengaturan backup sesuai paket, cadangkan database dan objek Storage secara terpisah, serta uji pemulihan ke lingkungan nonproduksi. Jangan mengekspor rahasia atau data autentikasi ke GitHub.

## Checklist rilis

- CI terbaru hijau, migrasi sinkron dan advisor ditinjau.
- Uji masuk, TOTP, logout, CRUD produk, foto, kategori, outfit dan ekspor melalui akun pemilik.
- Uji klik nyata, redirect, statistik, gambar dan social card pada deployment HTTPS.
- CI menyimpan laporan Lighthouse mobile JSON dan ringkasan skor pada artifact ootd-browser-and-performance-evidence. Pengukuran lokal tanpa kredensial atau katalog nyata adalah baseline, bukan penerimaan produksi. Target blueprint: performa 90+, aksesibilitas 95+, SEO 95+; target internal best practices 90+. Ulangi pada deployment HTTPS dengan katalog berisi data nyata.
- Verifikasi domain, pemulihan dan rollback. Jangan menganggap merge sama dengan deployment.
