# Penerbitan Story

Facebook dan Instagram memiliki pengaturan terpisah. Story baru dibuat untuk konten yang memenuhi syarat sesudah publikasi induk terkonfirmasi. Sistem memeriksa platform, slot, revisi, media dan produk sebelum mengirim. Postingan teks saja tidak dibuat menjadi gambar Story. Jangan menambah overlay atau teks.

## Sumber dan penyimpanan

- Video mendatang yang belum diproses dapat memakai MP4 Reels privat yang masih cocok dengan produk dan revisi. Untuk mengganti salinan yang sudah ada, ukuran dan ETag harus sama. Klaim penerbitan mengembalikan jalur bersama yang diperiksa kembali oleh penanda tangan di Edge.
- Foto editorial dan salinan lama tetap memakai berkas privat per antrean. Jalur pemulihan memakai lease dan memeriksa kesesuaian sumber. Batas video 12 MiB dan foto 2 MiB. Salinan mempertahankan isi tanpa kompresi tambahan.
- Jalankan versi Edge yang memahami sumber bersama sebelum migrasi referensi. Pastikan kalender tidak menandai media hilang dan referensi aktif tidak terpilih untuk pembersihan. Berkas yang telah pensiun harus lolos verifikasi arsip Drive dan pemeriksaan ulang referensi.

## Konfirmasi

- Facebook photo: stage unpublished photo, then photo_stories. Facebook video: start/upload/status/finish via video_stories. Persist pre-send media checkpoint; preserve any accepted provider post ID.
- Require the exact post ID with PUBLISHED status in the Page Story list before recording a confirmed Facebook Story. Missing confirmation remains uncertain; never retry public sends automatically.
- Instagram continues its own container and publish flow. Failures in Story processing never replay the parent post.
- Comment pinning and native clickable reshares are not implemented; no verified public API for these.
