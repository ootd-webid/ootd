# Studio: konten afiliasi
Buka Produk → Konten pada produk yang tersimpan. Pilih platform dan buat caption; Salin mempertahankan caption yang sedang tampil tanpa permintaan AI tambahan. Gunakan Buat variasi untuk meminta versi baru. Hashtag komentar terpisah. Unduh foto terpilih sebagai JPG 1080 px atau ZIP. Menyalin caption tidak menerbitkan konten. Penerbitan otomatis menggunakan antrean terjadwal tersendiri.
Edge Function ootd-caption menggunakan GEMINI_API_KEY (atau GOOGLE_AI_API_KEY / GOOGLE_API_KEY) dari Supabase Secrets; GEMINI_MODEL opsional. Key tidak masuk GitHub/browser. Google Search opsional; biaya/kuota Gemini berlaku. Jika grounding tidak tersedia, antarmuka menandai tren belum diverifikasi. Tidak ada jaminan viralitas.
Riwayat fingerprint server mencegah caption identik yang dinormalisasi untuk produk sama di seluruh admin, termasuk permintaan serentak; tidak menjamin seluruh teks semantik berbeda. Tidak ada batas permintaan tambahan per akun atau global OOTD. Batas RPM, TPM dan RPD resmi Gemini berlaku sesuai project/model. RLS menutup riwayat dan kuota dari anon/authenticated, backend service role saja. 

Nama alias secret lama yang didukung: `GeminiAPI OOTD`, `GeminiAPI_OOTD`, `GEMINIAPI_OOTD`, `GEMINI_API_OOTD`. Nama standar yang disarankan tetap `GEMINI_API_KEY`. Alias hanya berlaku bila secret tersedia dalam runtime Supabase, bukan secret milik layanan lain. Log konfigurasi hanya mencatat boolean keberadaan key.

Prioritaskan Flash-Lite yang tersedia. Grounding opsional dibatasi 12 detik; jika gagal, generasi JSON tanpa grounding menggunakan batas 30 detik. Percobaan validasi kedua tanpa grounding. Log hanya status HTTP dan kategori kegagalan, tanpa API key, prompt, atau respons model.

Segmen fashion disimpan terpisah dari kategori: men, women, kids, unisex, unknown. Gemini menentukan keduanya dalam satu permintaan; fallback tidak menganggap segmen yang tidak diketahui sebagai unisex. Caption normal tanpa Google Search agar ringan; centang tren untuk permintaan berikutnya. Modal membuat satu caption saat dibuka; membaca dan menyalin tidak memicu generasi tambahan. Variasi baru hanya diminta melalui tombol atau saat membuka platform yang belum memiliki caption. Tidak ada data rahasia disimpan di browser. Riwayat deduplikasi tetap lintas admin.

## Product SEO
The Studio automatically optimizes a changed product title at save (checkbox can be disabled). Classification and title generation share a request; when URL Context fails or marketplace/product match is uncertain, a second request uses only admin product data. URL retrieval status comes from the Gemini response metadata, not the model's claim alone. Existing product slugs and reviews, prices, affiliate URLs are unchanged. Free-tier requests are quota limited; Google may use free-tier input to improve its products. Do not enter private customer data. Re-optimize an existing product via the card menu.

## Sinkronisasi marketplace

Ikuti [pengaturan sinkronisasi](market-sync-settings.md). Jadwal, usia minimum, interval, mode dan kolom yang diizinkan berasal dari pengaturan pemilik. Setiap batch harian menangani hingga tiga produk yang memenuhi syarat. Mode tinjau menyimpan usulan. Mode otomatis dapat menerapkan nilai tervalidasi pada kolom terpilih setelah memeriksa versi produk dan tautan. Pertahankan nilai lama ketika sumber tidak tersedia. Jangan mengarang harga atau ulasan.

## Clean catalog descriptions
Deterministic normalization removes pasted marketplace URLs, old rupiah prices, promotional calls to action, hashtags and selected hype phrases. Product materials, sizes, colors, and other facts remain. The same normalizer is used for admin save, AI suggestions and SEO metadata; original affiliate links and price fields are not modified. No additional AI requests are needed.
