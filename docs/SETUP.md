# Menjalankan OOTD

Produksi memakai Cloudflare Workers (lihat wrangler.jsonc), React dan Supabase. Gunakan Node.js 22+ dan npm ci.

1. npm run typecheck:production, npm test, npm run audit.
2. npm run build:cloudflare menghasilkan out/cloudflare.
3. Deploy melalui integrasi GitHub main pada Cloudflare Workers Builds. Pastikan domain publik dan Studio sudah terhubung; jangan mengubah DNS untuk refactor.
4. Verifikasi status build, deployment, website publik, sitemap, detail produk, dan login Studio.

Frontend hanya memakai endpoint proyek dan publishable key di config/public-project.json. Secret Gemini dan Supabase server hanya berada di lingkungan backend. Jangan memasukkan secret ke bundle browser.

Admin lokal: npm run build:admin, npm run start:admin, buka http://127.0.0.1:4173. Launcher Windows tersedia pada artifact admin privat CI. Server loopback tidak boleh diekspos.

Buat akun admin melalui Supabase Authentication setelah persetujuan pemilik, gunakan trusted app_metadata.role=admin. Konfirmasi email, native Auth limits, dan aturan MFA. Jangan mengubah role dari user_metadata. Uji autentikasi dengan akun nyata secara terotorisasi.

Pratinjau offline: npm run build:static. Pratinjau terhubung: npm run build:catalog; origin API dapat membatasi akses. Next.js lama hanya untuk kompatibilitas: npm run dev:legacy, npm run build:next, npm run start:legacy. Konfigurasi .env.example untuk jalur lama bukan prasyarat build Cloudflare.

CI memisahkan verify produksi dan job kompatibilitas Next. Migrasi database yang sudah tercatat tidak boleh dijalankan ulang. Tema manual terang/gelap, uji mobile/desktop, keyboard, dan alur admin.

Rute admin Next legacy hanya redirect ke https://studio.ootd.web.id/; jangan menggunakan kredensial pada deployment Next lama. Login, MFA dan CRUD dikelola oleh Studio aktif.
