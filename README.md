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

## Migrasi static frontend (tahap 1)

`npm run build:static` membuat `out/static-preview/` tanpa server Next.js. Isi hanya URL dan publishable key Supabase (opsional untuk preview offline). Build ini belum untuk rilis: foto, pembelian, statistik, autentikasi admin dan CRUD belum dipindahkan ke backend Edge Functions/RPC. Tidak ada service key di bundle. Rute detail memakai query string untuk kompatibilitas hosting statis. Font menggunakan fallback sementara; port font asli diperlukan sebelum rilis. Jangan mengaktifkan GitHub Pages deploy sampai alur lengkap, uji RLS/MFA, dan kesesuaian ketentuan GitHub Pages dikonfirmasi. GitHub Pages membatasi situs bisnis/komersial dan menyarankan tidak mengirim kata sandi melalui situs Pages; autentikasi perlu origin yang sesuai. Lihat https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits.

## Publikasi desain sementara di GitHub Pages

`index.html` adalah halaman informasi pratinjau tanpa transaksi, login, data produk atau pelacakan. Jika Pages memakai `main` dan root, halaman ini menggantikan README. Workflow `pages.yml` menyalin hanya HTML dan CSS yang diperlukan ke artifact Pages; pilih GitHub Actions sebagai Source di Settings → Pages untuk menggunakannya. Jangan mengubah CNAME/DNS yang sudah ada. Preview React interaktif tetap artifact CI terpisah hingga backend dan kelayakan hosting selesai diperiksa. Jangan publikasikan layanan komersial/login di Pages tanpa memastikan kesesuaian aturan platform.

## Migrasi backend publik (tahap 2)

Edge Function `ootd-public` melayani GET `/foto/:uuid?size=small`, `/sampul/:uuid`, dan `/go/:slug` sebagai JSON. Permintaan harus membawa header `apikey` dengan publishable key proyek. CORS mengizinkan https://ootd.web.id; klien tanpa Origin dapat menguji dengan kunci publik. Gateway JWT dinonaktifkan khusus fungsi ini karena handler memverifikasi kunci publik sendiri; kunci publik bukan identitas pengguna. Akses data memakai client anon/RLS, storage privat ditandatangani server hanya setelah validasi referensi dan path. Resolusi afiliasi hanya mengizinkan hostname marketplace yang sah. Jangan memasukkan secret key ke frontend. Fungsi belum mencatat klik/kunjungan dan belum disambungkan ke publikasi Pages. CI mencakup unit test handler serta live smoke test menggunakan publishable key saja; rotasi key memerlukan pembaruan fixture. Pengujian foto nyata dan tautan valid memerlukan data katalog yang sah.

## Panel admin privat lokal (tahap autentikasi)

Jalankan `npm ci`, `npm run build:admin`, lalu `npm run start:admin`. Buka hanya `http://127.0.0.1:4173`. Atau unduh artifact `ootd-admin-private` dari CI yang lulus, ekstrak, jalankan `node server.cjs` di folder hasil ekstraksi. Node 22+ diperlukan. Server hanya mendengarkan loopback dan mengirim CSP/no-store; token disimpan dalam memori tab, bukan localStorage. Login langsung ke Supabase Auth dengan rate limit bawaan Supabase, bukan limiter Next.js lama. MFA TOTP/AAL2 dan app_metadata.role admin diwajibkan; database tetap menjalankan RLS. Buat akun pemilik melalui dashboard Supabase Auth, verifikasi email, baru beri app_metadata role admin melalui tindakan admin terotorisasi; jangan gunakan user_metadata. Tidak ada akun/kata sandi otomatis. `/adminlogin/` pada Pages hanya petunjuk, bukan formulir password. Fitur awal: ringkasan, daftar produk/outfit baca saja, kategori tambah/edit dan pengaturan hero. Galeri, CRUD produk/outfit, ekspor, ubah kata sandi, konfigurasi role dan QA autentikasi nyata belum selesai. Tidak ada publikasi bundle privat ke Pages. Lihat https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits.

### Editor produk panel lokal

Menu Produk kini mendukung tambah/edit, pencarian, filter kategori/status, urutan, 50 item per halaman, status tayang/sembunyi, penanda harga dicek, sampah dan pemulihan 30 hari (kembali sebagai tersembunyi). Validasi produk memakai schema yang sama dengan Next.js; semua operasi memakai sesi admin AAL2 dan RLS. Slug produk lama dipertahankan. Galeri, autofill metadata eksternal, bulk action dan outfit editor belum dipindahkan. Jangan menyatakan CRUD terverifikasi sebelum menguji akun pemilik nyata.

### Galeri foto panel lokal

Editor produk yang sudah tersimpan memuat galeri melalui Storage privat dengan token admin AAL2, memakai object URL lokal untuk pratinjau. Foto JPG/PNG/WebP hingga 5 MB, maksimal enam, dikonversi di browser ke WebP 360/1080 dengan orientasi gambar, batas 32 MP setelah decode dan tanpa pembesaran. Animasi ditolak. Urutan drag/drop atau tombol memakai RPC reorder_product_images; foto pertama menjadi sampul. Upload memakai path UUID dan tidak overwrite; cleanup terbatas pada upload yang gagal secara terkonfirmasi. Validasi browser bukan batas keamanan server; RLS, batas bucket dan constraint DB tetap berlaku. Penghapusan foto lama dan cleanup orphan belum dipindahkan, terutama karena foto dapat direferensikan oleh outfit. Uji upload nyata memerlukan akun pemilik MFA dan data produk.

### Editor outfit panel lokal

Menu Outfit set mendukung daftar 30 per halaman, tambah/edit set, pilihan 2–50 produk unik, pengurutan, sampul dari foto produk atau unggahan WebP maksimum 1600×1600, pratinjau privat dan titik hotspot (klik atau koordinat 0–100%). Penyimpanan memakai RPC `save_outfit_editor` dengan MFA AAL2 dan RLS, tanpa perubahan skema. Sampul lama tidak dihapus otomatis. Penggantian sumber sampul menghapus titik lama. Uji simpan dan unggah nyata tetap memerlukan akun admin terverifikasi. Thumbnail daftar belum menggunakan foto sebenarnya.

### Integrasi katalog interaktif (pratinjau terhubung)

`npm run build:catalog` menghasilkan `out/catalog-preview/`, terpisah dari build offline `npm run build:static`. Hanya publishable key dan URL proyek disertakan. Katalog membaca RLS anon, gambar mengambil signed URL dari `ootd-public` melalui header apikey, pembelian menyelesaikan URL marketplace saat tombol diklik (navigasi tab yang sama). URL gambar divalidasi ke origin Storage privat proyek; cache memori terbatas dan kedaluwarsa. Statistik belum aktif, filter popularitas disembunyikan dan urutan awal terbaru. CORS Edge hanya mengizinkan origin produksi; CI fixture menguji integrasi melalui origin tersebut tanpa mengubah data. Artifact connected preview tidak dipublikasikan ke Pages; publikasi produksi tetap dibatasi sampai kelayakan penggunaan GitHub Pages dipastikan. Font fallback masih sementara.

### Menjalankan admin tanpa terminal (Windows)

Unduh artifact `ootd-admin-private` dari workflow P0 checks yang lulus pada main: https://github.com/ootd-webid/ootd/actions/workflows/ci.yml?query=branch%3Amain . Ekstrak seluruh ZIP, instal Node.js 22+ dari situs resmi bila diperlukan, klik dua kali `Buka-Admin.cmd`. Launcher memeriksa Node dan membuka browser ketika server loopback siap. Lihat `PETUNJUK.txt`. Untuk macOS/Linux jalankan `node server.cjs --open`. Server tidak boleh diekspos ke LAN atau internet. Panel memeriksa ulang sesi saat tab aktif dan berkala; kegagalan verifikasi mengembalikan tampilan login. Akun owner masih harus dibuat dan dikonfirmasi secara terpisah. GitHub Pages hanya halaman petunjuk, bukan admin online.

## Cloudflare Workers (online)

Cloudflare Worker `ootd` uses `wrangler.jsonc` and `npm run build:cloudflare` (output `out/cloudflare`). Build from `main` with Node.js 22; deploy command `npx wrangler deploy`. The combined assets contain the public React catalog and separate administrator SPA at `/adminlogin` and `/admin`. Only the existing public Supabase configuration is embedded; no secret or service role key. Admin uses exact approved HTTPS origins, owner email, app_metadata.role, MFA AAL2, memory-only sessions and database RLS. Refreshing the page requires sign-in again. Worker sends CSP, no-store for documents, cache for hashed assets, and www-to-apex redirect. Unknown routes return 404. No local launcher is served. Cloudflare custom domains must already be active; do not change DNS until verified. The temporary workers.dev origin can open the login/catalog, but the public photo/affiliate Edge API allows the apex origin only. Public catalog remains noindex until deployment QA; visit/click analytics are not yet migrated. CI/CD must be connected in Workers Settings > Builds; no VITE_* environment variables are needed for this build. Keep production deployments gated on passing CI; use versions upload for preview or disable non-production deployments.

### Public admin UI sandbox
`/admin-demo` uses a separate browser bundle with the same dashboard/editor components and an isolated in-memory fixture adapter, no Supabase credentials or network access (CSP connect-src none). Enabled via Worker var ADMIN_DEMO_ENABLED=true; set false in wrangler.jsonc and deploy to disable globally. The demo Settings switches only simulate login and MFA within the sandbox session, and reset on reload. The real admin remains password + MFA AAL2; no RLS changes. Never paste real credentials into the demo. Demo data changes are not persisted.

### Editor produk dan beberapa akun admin

Panel online dan privat lokal menerima akun Supabase yang emailnya sudah dikonfirmasi, memiliki `app_metadata.role=admin`, dan menyelesaikan MFA TOTP (AAL2). Buat akun masing-masing pengelola melalui Supabase Auth dan tetapkan role lewat kontrol admin tepercaya. Panel tidak menerima perubahan role dari browser. Cabut role dan sesi ketika pengelola berhenti. Gunakan akun individual agar riwayat dapat dibedakan.

Simpan draf sebelum mengunggah foto atau video. Video MP4/WebM hingga 25 MB disimpan di bucket privat, dan hanya dapat diputar publik setelah produk terlihat. Ulasan diinput manual dengan sumber marketplace dan bintang 1–5. Rata-rata hanya menghitung ulasan yang dicantumkan. Riwayat privat mencatat pembuat produk dan pengunggah foto/video berdasarkan identitas sesi Supabase. Tindakan sebelum migrasi bisa tidak memiliki riwayat.
