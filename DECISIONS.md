# Keputusan arsitektur OOTD — P1

- Runtime kanonik: Cloudflare Workers + React + Supabase. GitHub Pages hanya preview informasi. Next.js lama bukan jalur produksi.
- Build browser terpisah untuk storefront dan Studio, tanpa runtime Next. Model katalog, brand, dan tema berada pada modul bersama.
- Routing produksi berdasarkan hostname. Studio hanya di studio.ootd.web.id dan fallback lokal loopback; admin di apex dan demo ditolak. Preview tidak diindeks.
- Public REST menggunakan publishable key dan RLS. Tanda tangan Storage dibuat backend setelah validasi referensi. Auth admin memakai trusted app_metadata, aturan MFA akun, dan RLS. Tidak menyimpan token admin di localStorage.
- Perubahan harga hasil AI harus disetujui admin; simpan produk tetap dapat dilakukan saat AI gagal. Optimistic version check mencegah perubahan editor lama menimpa versi baru.
- SEO produksi di Worker, bukan Next.js. Sitemap dinamis memiliki fallback snapshot terbatas; preview dan Studio noindex. Analitik Next lama belum dimigrasikan.
- Produksi dan legacy diperiksa oleh job CI berbeda. Legacy tetap diuji sampai pengganti yang ekuivalen dan rencana rollback tersedia. Lighthouse legacy bukan pengukuran produksi.
- Editor Outfit Set Studio yang tidak dapat dijangkau dipensiunkan; tabel, migrasi, Storage, RPC, dan rute publik kompatibilitas tidak dihapus pada P1-A.
- Jangan menghapus indeks FK berdasarkan statistik kosong atau objek Storage tanpa verifikasi referensi dan backup. Jangan mengubah DNS atau autentikasi sebagai bagian refactor.
- Pengujian akun admin nyata, marketplace nyata, dan Core Web Vitals produksi tetap diperlukan.

Keputusan historis sebelumnya tersedia pada commit sebelum P1: 9fa99996f73119578b6988bb7fcbc445a6b98caa.

P1-B: autentikasi Next lama dan seluruh aksi tulis admin dipensiunkan. Rute Next admin lama mengarah ke Studio tanpa menerima kredensial. Worker tetap menolak admin pada apex. Database, native Auth limits, RLS dan Cron tidak diubah.
