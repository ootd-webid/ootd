# P5 release gate — production consistency

Audit baseline: 2026-12-09 WIB, main d40bfe46063efe6911302db74adc0b6a64c87cf7. Main CI 48143884870 passed. PR #202 audio recovery merged; real Android MP4/AAC upload not yet verified.

## Changes applied
- Reconcile migration names (remote timestamps differ from repo timestamps): 96/96 matched. Apply previously missed Journal distribution metrics, product caption voice and text-only search retirement. Initialize pgvector before setting its per-function GUC; do not broaden DB role privileges. Verify 25 text embeddings retained, photo index removed, 198 product images remain. Journal metrics and distribution tables now exist; anonymous report and metric-write calls denied. Caption SQL produces branded, product-identity hashtags; prepared drafts were not rewritten.
- Compare every deployed file against the pinned main Git blob hash, including shared imports: eight tracked Edge Functions. Search v4 and social v53 deployed; four drifted social modules updated, preserving the existing authorization, provider settings and schedules. Seven other functions after search deployment had identical content. The legacy drive probe is outside this tracked set; review before any removal.
- Main CI now checks cover, team and social-media entrypoints alongside existing checks for the other five.

## Evidence and remaining gates
- 60/60 public tables had RLS before Journal migration; verify newly added tables too. Security advisor: 49 informational RLS-without-policy notices (review service-only intent), 1 extension schema warning, 11 executable SECURITY DEFINER notices and 1 leaked-password protection warning. These are findings, not verified exploits. Review each RPC's role gate; public login-state disclosure is intentional. No blanket revocation or extension relocation. Password protection availability/configuration must be checked before change.
- Performance advisor: 1 missing primary key, 9 unused indexes (photo index now removed by approved feature retirement), 2 overlapping permissive Journal read policies. Do not drop indexes based solely on cumulative usage.
- 21 active cron jobs had zero recorded SQL execution failures in the last 24h. A successful scheduler tick does not prove remote publication. Facebook/Instagram queue: nine due draft rows and one skipped row; confirm actual publication receipts separately, without sending duplicate posts or changing owner-approved schedules. Latest published Journal article at 07:00 WIB Dec 8; next daily run not yet due at audit. Drive queue 25/25 revisions synced, no recorded error.
- Storage 456.47 MB (decimal); product-videos 49 objects, 24 above 5 MiB, max 16.97 MiB. Legacy rendition backfill and server FFmpeg fallback remain mandatory before final media sign-off. Do not overwrite Drive masters; preserve source versions, verify audio/video and size before linking, reconcile queued social references. Browser PR #202 does not supply server fallback.
- Content Intelligence phase B persisted facts/angle metadata and contextual SQL hashtag refinements remain unfinished. Do not claim all editorial quality validated.
- Real authenticated Studio mobile/desktop/tablet checks and deployed frontend version evidence still outstanding.

## Release procedure
1. Pin tested main SHA; inspect PR and main workflow conclusions and browser evidence.
2. Compare remote migration ledger with repo by exact name or verified version mapping; review missing migrations and dependencies in chronological order. Do not blindly run db push: historical remote timestamps differ.
3. Compare every deployed Edge file with repo blob hashes and expected JWT configuration. Deploy only reviewed changed bundles including transitive imports. Verify version/status and content after deployment. Do not put management secrets into CI or public environment variables.
4. Verify security grants, RLS, search features, photo/video limits, storage and archive consistency; distinguish cron health from publication receipts.
5. Verify public and authenticated UI, upload with real MP4 audio, server fallback, recovery and rendition backfill. Mark P5 complete only when evidence is recorded. No automatic external publication during a release audit.

Advisor references: https://supabase.com/docs/guides/database/database-linter ; https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection .
