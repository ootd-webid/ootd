# OOTD — budget GitHub Actions dan runner

Repo wajib private. Jangan mengaktifkan billing berbayar, mematikan required checks, atau merge perubahan kode sebelum CI lulus hanya untuk mengatasi limit. Cloudflare Workers tetap runtime publik/Studio; Supabase tetap database/Auth/Storage dan scheduler. Worker media menggunakan FFmpeg native, Node 22 dan GitHub OIDC; jangan memindahkannya ke Edge/Worker gratis tanpa benchmark, autentikasi pengganti, dan uji antrean.

## Mode operasi
| Mode | Variabel repo | Jadwal worker media |
|---|---|---|
| Hosted fallback (default) | Tidak diatur / false | Setiap jam, menit 07 |
| Dedicated media runner | OOTD_MEDIA_SELF_HOSTED=true | Menit 07, 22, 37, 52 |
| Dedicated CI runner | OOTD_CI_SELF_HOSTED=true | CI push/PR/manual sesuai workflow |

Hosted fallback mengurangi job terjadwal dari 96 menjadi 24 per hari (75%). Pada bulan 30 hari, 720 job terjadwal; biaya aktual tergantung durasi setiap job, retry, CI dan penyimpanan. Bukan jaminan cukup untuk seluruh kuota. Story, konversi media, audio Journal dan arsip Drive bisa menunggu sampai jadwal berikutnya, atau lebih lama bila backlog/runner offline. Jadwal publikasi database tidak diubah. Periksa kesiapan media sebelum slot dan gunakan manual dispatch bila kuota tersedia.

CI mempertahankan audit, typecheck, unit test, pemeriksaan Edge, SQL terisolasi, build, browser regression untuk setiap perubahan kode. Hanya PR yang seluruh perubahan berupa README.md atau docs/*.md dapat melewati suite; diff kosong/gagal, workflow, tes, konfigurasi, kode atau migrasi selalu menggunakan suite lengkap. Push main dan manual selalu penuh. Artefak build/evidence disimpan tiga hari; simpan hasil yang dibutuhkan secara privat sebelum kedaluwarsa. Concurrency tetap membatalkan CI usang dan tidak membatalkan job media yang sedang memproses klaim.

## Setup runner (manual, tidak ada token dalam repo)
1. Gunakan dua lingkungan Ubuntu 24.04 x86-64 yang terisolasi: satu CI (label ootd-ci), satu media (label ootd-media). Tidak boleh menggunakan workstation pribadi yang memuat kredensial, ataupun satu runner persisten bersama untuk kode PR dan operasi produksi. Prioritaskan VM/runner ephemeral bersih, terutama CI; hanya akses untuk repo privat OOTD, bukan fork. Jangan mengaktifkan untuk kontributor yang tidak dipercaya.
2. Siapkan Git, Node 22, Docker untuk CI, FFmpeg/ffprobe, font DejaVu, dependency Chromium/Playwright, kapasitas disk dan koneksi jaringan yang memadai. Jalankan runner sebagai akun khusus non-root; akses Docker/sudo harus hanya dalam VM terisolasi. Pastikan service otomatis start dan perangkat media selalu online.
3. Buka Settings > Actions > Runners > New self-hosted runner (Linux x64). Ikuti perintah registrasi GitHub dan pasang label yang sesuai. Jangan kirim registration token atau secret ke chat atau Git.
4. Setelah runner berstatus Idle dan label tepat, aktifkan masing-masing variabel melalui Settings > Secrets and variables > Actions > Variables. Jangan set true sebelum runner siap. Uji CI pada branch tepercaya; untuk media, uji health/fixture dan konfirmasi dukungan klaim GitHub OIDC di Edge sebelum switch, lalu verifikasi satu dispatch main dan pantau antrean. Jangan melonggarkan validasi token/OIDC.
5. Jika gagal, kembalikan variabel ke false; hosted fallback membutuhkan sisa kuota. Runner offline tidak otomatis failover; jangan jalankan duplikat worker dengan klaim yang sama. Periksa receipt/status sebelum retry penerbitan.

## Operasi hemat kuota
- Gabungkan perubahan terkait dalam satu commit/PR, batasi re-run hanya bila penyebab teridentifikasi.
- Pantau Billing & Licensing > Usage > Actions serta job duration; pastikan budget menghentikan pengeluaran berbayar.
- Monitor setiap hari kesiapan media, Story, arsip Drive, Journal audio, dan backlog. Jika antrean tidak memenuhi SLA, jangan mengurangi jadwal lebih jauh; prioritaskan runner media online.
- PR #242 perlu CI lengkap pada commit akhir sebelum merge. Workflow baru ini juga perlu CI lengkap dan verifikasi runner; jangan mengklaim deploy atau publikasi sukses hanya karena commit tersimpan.
