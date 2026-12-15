# Foto Lookbook dan media produk

## Katalog

Ikuti [kontrak Lookbook](lookbook-fidelity-contract.md). Penjadwal otomatis utama berjalan setiap lima menit. Penjadwal cover lama dinonaktifkan. Pertahankan foto asli, urutan galeri, versi produk dan batas 60 foto. Pembuatan, peninjauan dan penayangan memiliki status berbeda. Jangan menayangkan pratinjau yang belum memenuhi syarat atau mengaktifkan penyedia berbayar saat membersihkan kode.

## Penyimpanan

Gunakan turunan WebP sesuai ukuran tampilan. Pertahankan master dan verifikasi hasil arsip melalui [alur Drive](google-drive-archive.md). Jangan menghapus referensi produk untuk menghemat ruang.

## Product social media
- Scheduled Facebook, Instagram and Threads product photo posts use only a current Lookbook 1080px source. Rotate by channel. Never use 360px thumbnails or independently generated legacy cover variants as product-photo fallback.
- The existing rendition worker creates compatible JPEGs and prioritizes scheduled work. Current Lookbook images are also prewarmed and retained, within the existing storage budget. Unsent future stale photo drafts can swap only to a current source with a verified JPEG receipt; preserve caption, schedule and product identity. No mutation of sent, uncertain or in-flight publications.
- Editorial narrative cards, video Reels, and unchanged Story delivery keep their own media policy. The explicit owner-requested independent portrait/vertical cover tools for manual use are separate, not part of the scheduled Lookbook photo pipeline.
- No secret keys or direct Storage metadata mutations are needed to generate a rendition. Use the worker's established claim/finish path.

## Release checks
Run unit, Edge typecheck, database and browser regression tests. Use the live network audit for mobile/desktop actual response body and Resource Timing; inspect visual sharpness separately. A merge/build is not by itself proof of successful generation or social readiness. Audit actual active gallery coverage, archived masters, ready renditions and unsent draft references before declaring a migration complete.
