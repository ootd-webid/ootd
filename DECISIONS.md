# P0 decisions

- Next.js App Router, TypeScript, npm lockfile and read-only CI. CSS tokens match the supplied prototype; no additional palette or font.
- Public storefront uses anonymous Supabase client (no cookies/service secret), cached data and ISR at 300 seconds. P1/P5 writes must invalidate the storefront tag and public path after successful changes; do not cache admin queries.
- Manual theme only, default light, localStorage with graceful failure and constant early bootstrap shared across routes. Admin CSP authorizes its exact hash; admin remains dynamic and no-store.
- Brand and hanger reusable; split styles by tokens/base/storefront/admin. No inactive filter buttons or mock catalog records: product features are P1/P2.
- Auth checks owner email and trusted app_metadata role, server guards plus proxy, atomic 5-attempt/15-minute limiter, secure cookie cleanup. Initial account, hosting secrets and native Auth settings require confirmation and live configuration. MFA TOTP wajib (AAL2), termasuk RLS dan aksi admin.
- Eleven recorded remote migrations are canonical; do not reapply recorded migrations. Private fashion-images storage; signed delivery in P1/P2. Cron removes stale limiter rows; existing indexes retained for future features.
- Remaining P0 acceptance: real owner login/logout, hosting environment, public data revalidation with real settings, full visual/admin browser and production performance measurements. Production runtime and DNS still require verification.

## Final QA

- Katalog publik tidak menampilkan outfit dengan kurang dari dua produk yang dapat diakses publik. Sampul dari foto yang tidak tersedia memakai foto item lain; hotspot disembunyikan ketika sampul berubah. Data admin tidak dihapus otomatis.
- Kode SEO dan UI memakai resolver sampul yang sama. Klien publik tanpa sesi dipakai bersama.
- Setelah membuat produk, admin langsung menuju halaman edit untuk mengunggah foto.
- Tidak menghapus indeks FK berdasarkan statistik kosong. Tidak menghapus objek Storage tanpa memastikan referensi dan prosedur pemulihan.
- CI bukan pengganti pengujian akun admin aktual, data produksi dan Lighthouse. GitHub Pages statis bukan runtime untuk aplikasi ini.

- Migrasi backend publik: `ootd-public` mengembalikan JSON, tidak melakukan redirect langsung. Kunci publik pada header diperiksa sebelum query. RLS anon memutuskan visibilitas; service key hanya untuk tanda tangan Storage. CORS origin produksi eksak. Tidak ada mutasi DB, kredensial privat di browser, atau pencatatan trafik sebelum secret dan trusted IP dikonfirmasi. Frontend Pages tetap pratinjau informasi.
