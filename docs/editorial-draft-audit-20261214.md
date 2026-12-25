# Editorial draft audit — 2026-12-14 WIB

Read-only production snapshot before this PR. Counts are records, not confirmed publications, unless indicated.

- Meta: 122 non-archived draft rows (33 without publication receipt, 84 published receipts, 4 failed, 1 uncertain). Zero extra commercial wording beyond canonical internal #afiliasi marker; zero flagged comment-tag banks. Future slots: 29, including 14 internal markers.
- Threads: 18 unpublished records (9 queued, 7 failed, 2 uncertain); no flagged wording beyond the internal marker. Future rows 15 (9 queued, 6 failed). Never replay uncertain sends.
- Journal: 2 draft and 10 published articles, no matching wording in title/excerpt/body.
- Active catalog: 40 non-deleted products, no flagged wording in names or notes.
- Caption history: 130 entries (18 comments, 39 Facebook, 2 Instagram, 69 Shopee, 2 TikTok), no extra matching wording beyond internal marker.
- Draft refresh batch: 26 applied, 7 queued, 7 failed (3 provider HTTP 429, 2 quota, 2 caption validation); no matching additional wording in inspected output fields. Preserve quota and revision safeguards.

The audit matches Indonesian/English affiliate, commission, ad, sponsor and common disclosure label variants; it is not proof of every possible language variant, image overlay, live platform post, or all regulatory obligations. Internal commercial metadata is retained: it is not a topical hashtag and cannot be removed from the database without breaking validation. Do not suppress required material-connection disclosures, including platform-required disclosure tools. Meta publication fallback for commercial feed remains; this change specifically rejects unnecessary label text inside generated editorial copy and excludes unrelated labels in topical comment hashtag banks. Never infer a paid relationship is absent. No content-row mutations needed based on this snapshot. No scheduled media or publication receipt changed.

Other operational snapshot:
- Failed editorial Instagram photo 12:00 WIB: meta_http_500_1, 3 attempts, no provider receipt or saved container. Do not blindly repost; diagnose pre-send failure and use established recovery workflow when verified safe.
- Storage 706.44 MB; no eligible confirmed-story cleanup paths at snapshot; old-video stage gate remains closed at 700 MB. No deletion or override.
- 34 of 40 active products have primary Lookbook at position zero; six require further review/appropriate generation. Do not auto-approve failed visual fidelity.
- Owner manual activation: Rofiq confirmed with password set; no first sign-in recorded in prior check.
- CI and deploy both changed Edge Functions only after successful merge and source comparison. Production UI verification, provider diagnostics and remaining operations not completed by this PR.
