# Jadwal publikasi OOTD

Jadwal berikut cocok dengan antrean produksi pada 16 Desember 2026. Perubahan oleh pemilik di Studio mengesampingkan contoh ini. Semua jam memakai WIB.

| Kanal | Waktu dan format |
| --- | --- |
| Journal | 07.00 artikel |
| Facebook | 09.00 Reels · 12.00 teks · 16.30 teks · 17.30 foto · 19.00 Reels |
| Instagram | 09.00 Reels · 12.00 foto · 15.00 foto · 17.00 foto · 19.00 Reels |
| Threads | 08.00 teks · 10.00 foto · 13.30 foto · 16.00 teks · 19.30 foto |

Gunakan kalender Studio untuk melihat slot aktual. Format Threads dapat berubah mengikuti strategi dan media yang tersedia. Story menunggu konfirmasi penerbitan induk dan pemeriksaan revisi. Jangan memutar ulang kiriman yang statusnya belum pasti.

Pinterest mengikuti sakelar penerbitan pemilik. Saat dimatikan tanpa pekerjaan queued atau sending, jadwal pemeriksaannya dijeda. Saat dihidupkan kembali, jadwal yang sama dapat berjalan tanpa membuat job baru. Jika masih ada pekerjaan aktif saat sakelar dimatikan, pertahankan pemeriksaan untuk rekonsiliasi. Setelah antrean selesai, pengelola database dapat menjalankan `select ootd_private.sync_pinterest_schedule();`.

Lihat [alur Story](story-publication.md), [pemulihan](publication-recovery.md) dan [persiapan media](actions-budget-runbook.md).
