# OOTD — ootd.web.id

**Outfit Of The Deen** · Wear Your Values.

Katalog kurasi fashion dengan tautan menuju marketplace. Produksi menggunakan React + TypeScript (esbuild), Cloudflare Workers, Supabase Postgres/Auth/Storage/Edge Functions.

## Arsitektur aktif

| Lokasi | Fungsi |
|---|---|
| static/ | Storefront publik React |
| admin-client/ | OOTD Studio |
| components/ dan lib/ | UI dan logika bersama |
| cloudflare/ | Routing domain, keamanan, thumbnail, canonical metadata dan sitemap |
| supabase/functions/ | API publik, layanan Studio, konten, penerbitan dan arsip |
| supabase/migrations/ | Riwayat skema database |
| app/styles/ | Token dan stylesheet bersama |

- Publik: https://ootd.web.id/; detail produk memakai `/?produk=<slug>`.
- Studio: https://studio.ootd.web.id/. Domain publik menolak akses admin. Mode tinjau Studio mengikuti pengaturan pemilik dan tidak membuka data privat.
- Worker preview bukan situs produksi dan tidak diindeks. GitHub Pages hanya halaman informasi desain tanpa autentikasi/transaksi.
- Runtime Next.js lama dipensiunkan; tautan publik lama untuk produk, kategori, outfit, dan informasi diarahkan ke rute query Cloudflare. Akses admin publik tetap ditolak.

## Build dan pengujian

Node.js 22+, npm. Jalankan:

```sh
npm ci
npm run typecheck:production
npm test
npm run audit
npm run build
```

Build default menghasilkan `out/cloudflare/`, menggabungkan storefront dan Studio. Build menolak bundle browser yang mengandung runtime Next.js. Konfigurasi publik ada di `config/public-project.json`; tidak boleh berisi secret key. Deploy Worker mengikuti `wrangler.jsonc` dari branch main. Cek hasil build dan deployment terpisah.

- `npm run build:static`: pratinjau offline, tanpa data produksi.
- `npm run build:catalog`: pratinjau terhubung dengan konfigurasi publik; akses data bergantung pada kebijakan origin API.
- `npm run build:admin && npm run start:admin`: Studio privat lokal di http://127.0.0.1:4173. Jangan mengekspos server ke LAN/internet. Build admin lokal juga menyediakan launcher Windows; artifact CI tidak diunggah saat repositori publik.

CI memeriksa satu runtime produksi: instalasi bersih, audit dependensi, typecheck seluruh kode TypeScript yang didukung Node, unit test, build dan browser regression. Pengujian aksesibilitas memakai storefront aktif, bukan Next lama.

## Operasional Studio

Gunakan akun individual Supabase terverifikasi dengan trusted `app_metadata.role=admin`. TOTP mengikuti pengaturan keamanan akun; RLS tetap menegakkan persyaratan akses. Sesi standar memakai sessionStorage. Studio online dapat memakai localStorage saat pengguna memilih untuk mengingat perangkat. Server tetap memeriksa akun, keanggotaan dan MFA. Jangan memberikan role lewat user_metadata. Tidak ada akun demo atau password bawaan.

Simpan produk sebelum mengunggah foto/video. Foto divalidasi dan dikonversi WebP 360/1080; maksimal 60 foto per produk. Video MP4/WebM maksimal 25 MB sebelum pemrosesan. Produk dapat dikelola lewat kategori, status, pencarian, filter, sampah/pemulihan, dan riwayat. Harga, varian dan ulasan berasal dari data admin atau rekomendasi AI yang disetujui. Judul/kategori memiliki fallback lokal bila AI gagal. Outfit Set sudah tidak tersedia di navigasi Studio; tautan outfit publik kompatibel dan data SQL terkait dipertahankan untuk kompatibilitas.

Cron memeriksa jadwal harga setiap menit. Pengaturan marketplace menentukan jam WIB, usia minimum produk dan interval pemeriksaan. Satu batch harian mencakup maksimal tiga produk aktif. Tidak mengubah harga publik tanpa persetujuan admin. Detail lihat [affiliate-content](docs/affiliate-content.md).

## Operasi dan pemulihan

- Supabase Cron mengatur penerbitan dan memeriksa konfirmasi. Jadwal media GitHub Actions menyiapkan berkas, sedangkan waktu tayang mengikuti antrean masing-masing platform.
- Untuk 72 jam mendatang, Story video dapat memakai MP4 Reels yang identik. Salinan lama dan Story foto tetap didukung. Pembersihan media sosial menunggu pemeriksaan referensi dan verifikasi arsip Drive. Jangan menghapus objek aktif melalui SQL.
- Ringkasan pemilik menampilkan status sistem dari Supabase setiap 15 menit. Periksa kiriman dengan hasil belum pasti di platform sebelum mencoba ulang.
- Pemeriksaan PR wajib mencakup `verify` dan `scan`. Gunakan `npm run actions:budget -- YYYY-MM` dengan GitHub CLI yang sudah masuk untuk memperkirakan menit runner Linux pada bulan UTC. Periksa tagihan aktual secara terpisah.

## Keamanan dan rilis

Repositori publik: gunakan GitHub-hosted runner standar saja, batasi izin token, jangan unggah artifact Studio atau bukti browser publik. Lihat [panduan keamanan repositori publik](docs/public-repository-security.md).

Jangan commit secret key Supabase, OpenAI atau Gemini API key, token atau kredensial. Publishable key bukan identitas admin; RLS dan pemeriksaan server tetap wajib. API gambar/afiliasi menggunakan referensi publik yang tervalidasi; Storage tetap privat. Worker melayani metadata SEO dan sitemap di apex; Studio serta preview noindex. Studio menampilkan metrik kunjungan dan klik OOTD serta menyediakan tautan ke laporan GA4.

Jangan menerapkan ulang migrasi yang sudah tercatat. Cadangkan DB dan Storage, uji pemulihan sebelum penghapusan data. Tidak mengubah DNS saat refactoring. Verifikasi CI, halaman publik, sitemap, gambar, login/MFA/logout nyata, CRUD serta kuota AI. Pengujian fixture bukan bukti penerimaan akun nyata atau keberhasilan membaca marketplace.

Dokumentasi: [Setup](docs/SETUP.md) · [SEO](docs/production-seo-audit.md). Riwayat keputusan lama tersedia di Git.
