# OOTD — Actions pada repositori publik

Repositori saat ini publik. GitHub-hosted Ubuntu standar digunakan untuk CI, pemeriksaan konverter dan worker media; jangan mendaftarkan self-hosted runner ke repositori publik. Persiapan media berjalan pukul 01.00, 06.00, 12.00 dan 22.00 WIB. Pemeriksaan pemulihan pukul 03.37, 09.37, 15.37 dan 19.37 WIB melewati proses berat jika antrean kosong. Alur produksi media dan SEO memakai izin OIDC khusus. Jangan memberikan kredensial produksi ke PR.

- Pertahankan audit, typecheck, unit test, pemeriksaan Edge, SQL terisolasi, build dan browser regression untuk setiap perubahan kode.
- PR khusus dokumentasi dapat melewati build berat sesuai daftar di ci.yml. Setelah merge, CI dapat memakai hasil PR yang sukses bila induk dan isi Git cocok. Bila ragu, jalankan seluruh pemeriksaan.
- Build Studio dan evidence tetap dibuat untuk pengujian, tetapi artifact CI tidak diunggah ketika repo publik. Jangan menaruh token, data admin, signed URL atau hasil database produksi di log.
- Gunakan workflow Secret history scan untuk scan ref Git yang dapat di-fetch. Hasil publik hanya pass/fail; jangan mengunggah report mentah. Jika ada temuan, periksa Security alerts secara privat, verifikasi false positive, cabut/rotasi credential yang benar-benar bocor, lalu bersihkan riwayat jika diperlukan. Penghapusan commit tidak menggantikan rotasi.
- Jangan mengaktifkan billing, melonggarkan RLS, mematikan required checks atau mengubah kepercayaan OIDC demi meloloskan pengujian.
- Jika repo dikembalikan privat, evaluasi ulang kuota hosted menggunakan [audit pemakaian](actions-budget.md). Salinan publik/fork dan riwayat yang pernah terunduh tidak dapat ditarik kembali.

Lihat [public repository security](public-repository-security.md) untuk pemeriksaan pengaturan akun dan rollback.
