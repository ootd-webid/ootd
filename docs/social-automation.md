# Otomasi sosial

Pemilik mengelola koneksi melalui Pengaturan → Integrasi. Gunakan [kontrak operasi](social-automation-operating-contract.md), [jadwal](daily-content-schedule.md) dan [pemulihan](publication-recovery.md). Supabase memeriksa akun, keanggotaan dan tingkat autentikasi yang diwajibkan. Jangan menaruh token di panduan atau log.

## Penerbitan terjadwal

- Owner enables automatic publishing separately from draft generation. Only calendar-matching slots from the activation time, due within 15 minutes, are eligible. Existing overdue drafts are never replayed. The worker validates the current product, affiliate link and permissions, and obtains short-lived signed media URLs. Preparation errors can retry up to three times; ambiguous public sends are locked for Meta reconciliation, never automatically resent.
- Facebook text, single photo, multi-photo and Reels, and Instagram photo, carousel and Reels have adapters. Instagram Stories are deliberately blocked until their visual affiliate disclosure is implemented. Instagram hashtag comments require instagram_manage_comments. A missing comment permission no longer blocks the public post; the receipt records a failed comment. A potentially sent comment is never blindly retried. Facebook Reels remain submitted until Meta reports that they are public.
- Run mocked adapter tests, isolated DB permissions/claim/duplicate tests, Deno typecheck, CI/build, real media validation and owner-authorized live scheduled smoke test before switching OOTD_SOCIAL_PUBLISH_READY to true. Never print secrets, signed media URLs, or tickets. Do not requeue uncertain sends or comments without external confirmation.

## Media dan pemulihan

GitHub Actions menyiapkan media dalam satu runner dengan batas waktu per tahap. Pisahkan hasil konversi, publikasi dan verifikasi Drive. Gunakan [panduan Actions](actions-budget-runbook.md), [jendela media](social-draft-window.md) dan [aturan Story](story-publication.md). Pertahankan ID kontainer dan bukti pengiriman agar pemulihan tidak membuat unggahan ganda.
