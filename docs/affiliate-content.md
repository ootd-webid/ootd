# Studio: konten afiliasi
Buka Produk → Konten pada produk yang tersimpan. Pilih platform dan buat caption; Salin akan meminta versi baru setelah clipboard berhasil. Hashtag komentar terpisah. Unduh foto terpilih sebagai JPG 1080 px atau ZIP. Tidak ada posting otomatis.
Edge Function ootd-caption menggunakan GEMINI_API_KEY (atau GOOGLE_AI_API_KEY / GOOGLE_API_KEY) dari Supabase Secrets; GEMINI_MODEL opsional. Key tidak masuk GitHub/browser. Google Search opsional; biaya/kuota Gemini berlaku. Jika grounding tidak tersedia, antarmuka menandai tren belum diverifikasi. Tidak ada jaminan viralitas.
Riwayat fingerprint server mencegah caption identik yang dinormalisasi untuk produk sama di seluruh admin, termasuk permintaan serentak; tidak menjamin seluruh teks semantik berbeda. Batas 8 permintaan per menit dan 100 per hari per akun. RLS menutup riwayat dan kuota dari anon/authenticated, backend service role saja. 

Nama alias secret lama yang didukung: `GeminiAPI OOTD`, `GeminiAPI_OOTD`, `GEMINIAPI_OOTD`, `GEMINI_API_OOTD`. Nama standar yang disarankan tetap `GEMINI_API_KEY`. Alias hanya berlaku bila secret tersedia dalam runtime Supabase, bukan secret milik layanan lain. Log konfigurasi hanya mencatat boolean keberadaan key.

Prioritaskan Flash-Lite yang tersedia. Grounding opsional dibatasi 12 detik; jika gagal, generasi JSON tanpa grounding menggunakan batas 30 detik. Percobaan validasi kedua tanpa grounding. Log hanya status HTTP dan kategori kegagalan, tanpa API key, prompt, atau respons model.
