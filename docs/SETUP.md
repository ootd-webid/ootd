# Menjalankan OOTD

Produksi memakai Cloudflare Workers (lihat wrangler.jsonc), React dan Supabase. Gunakan Node.js 22+ dan npm ci.

1. npm run typecheck:production, npm test, npm run audit.
2. npm run build:cloudflare menghasilkan out/cloudflare.
3. Deploy melalui integrasi GitHub main pada Cloudflare Workers Builds. Pastikan domain publik dan Studio sudah terhubung; jangan mengubah DNS untuk refactor.
4. Verifikasi status build, deployment, website publik, sitemap, detail produk, dan login Studio.

Frontend hanya memakai endpoint proyek dan publishable key di config/public-project.json. Secret Gemini dan Supabase server hanya berada di lingkungan backend. Jangan memasukkan secret ke bundle browser.

Admin lokal: npm run build:admin, npm run start:admin, buka http://127.0.0.1:4173. Launcher Windows tersedia pada artifact admin privat CI. Server loopback tidak boleh diekspos.

Pemilik mengundang anggota dari Manajemen tim di Studio. Gunakan akun terverifikasi dengan app_metadata.role=admin dan keanggotaan aktif. Pemeriksaan server menentukan hak pemilik dan penerapan MFA. Jangan mengubah peran lewat user_metadata. Uji akses pemilik, anggota dan sesi tanpa login secara terpisah.

Pratinjau offline: npm run build:static. Pratinjau terhubung: npm run build:catalog; origin API dapat membatasi akses. Konfigurasi lokal tidak diperlukan untuk build Cloudflare.

CI memeriksa runtime produksi dan storefront aktual. Migrasi database yang sudah tercatat tidak boleh dijalankan ulang. Tema manual terang/gelap, uji mobile/desktop, keyboard, dan alur admin.

Admin hanya tersedia di Studio aktif. Akses admin pada domain publik ditolak.
