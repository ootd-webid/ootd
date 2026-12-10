# OOTD — Actions pada repositori publik

Repositori saat ini publik. GitHub-hosted Ubuntu standar digunakan untuk CI, pemeriksaan konverter dan worker media; jangan mendaftarkan self-hosted runner ke repositori publik. Jadwal media kembali setiap 15 menit. GitHub OIDC tetap hanya diberikan pada job media produksi di main; workflow PR tidak memperoleh OIDC produksi atau secret provider.

- Pertahankan audit, typecheck, unit test, pemeriksaan Edge, SQL terisolasi, build dan browser regression untuk setiap perubahan kode.
- Hanya perubahan dokumentasi murni dapat melewati suite berat; push main dan manual tetap penuh.
- Build Studio dan evidence tetap dibuat untuk pengujian, tetapi artifact CI tidak diunggah ketika repo publik. Jangan menaruh token, data admin, signed URL atau hasil database produksi di log.
- Gunakan workflow Secret history scan untuk scan ref Git yang dapat di-fetch. Hasil publik hanya pass/fail; jangan mengunggah report mentah. Jika ada temuan, periksa Security alerts secara privat, verifikasi false positive, cabut/rotasi credential yang benar-benar bocor, lalu bersihkan riwayat jika diperlukan. Penghapusan commit tidak menggantikan rotasi.
- Jangan mengaktifkan billing, melonggarkan RLS, mematikan required checks atau mengubah kepercayaan OIDC demi meloloskan pengujian.
- Jika repo dikembalikan privat, evaluasi ulang kuota hosted sebelum mempertahankan interval 15 menit. Salinan publik/fork dan riwayat yang pernah terunduh tidak dapat ditarik kembali.
- Oracle atau runner terisolasi dapat dipertimbangkan untuk pekerjaan berat di luar repo publik; bukan prasyarat sistem produksi sekarang.

Lihat [public repository security](public-repository-security.md) untuk pemeriksaan pengaturan akun dan rollback.
