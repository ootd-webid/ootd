# P3 — Production rollout and acceptance

This checklist is a release gate, not evidence of a completed deployment.

## 1. Before rollout
- Confirm current production time in WIB, scheduler health, Meta connection revision, and real scheduled P0 receipts: FB/IG Reels, FB/IG Stories (including FB text/photo), Threads video, and hashtag verification. A render-ready asset, cron success or GET capabilities response is not a publication receipt.
- Reconcile ambiguous sends using provider readback; never replay an uncertain publication. Independent Stories are not native reshares.
- Confirm CI is green on the merged release SHA. Record current migration names, function versions and deployed web build. Supabase migration version timestamps may differ from repository filenames; verify the schema and name, not timestamp alone.
- Review all changed functions, including imported files, against the release SHA; preserve unchanged files and JWT verification configuration. Do not print secrets, tokens, tickets or signed URLs in logs.

## 2. Ordered P1/P2 rollout (only after P0 acceptance)
- Deploy compatible caption/social/media code from the same merged SHA, including content-intelligence.ts, catalog-facts.ts and journal-audio.ts. Check old-schema behavior and existing worker compatibility first; do not dispatch new jobs until corresponding migrations exist.
- Apply P1 migrations in this order: content_intelligence_foundation, scheduled_caption_engine, catalog_topic_rotation, draft_refresh, refresh_media_swap. Then P2: studio_funnel_controls, studio_operations. Verify each migration's postconditions; stop on failure, do not continue blindly or reapply existing migrations.
- Before enabling the refresh batch, verify current ready media, revision checks, private storage, owner/contributor permissions, and scheduler behavior. Explicitly enqueue only eligible automatic future drafts. Preserve manual edits, current receipts and near-due slots. Do not force a mass rewrite or alter schedules.
- Review actual applied/candidate/failed/cancelled counts separately, inspect resulting copy and product claims, check article/audio and caption/image revision pairs, verify subsequent scheduled receipts. A failed or stale candidate must retain the original.

## 3. Studio/public acceptance
- Verify actual logged-in Owner and Contributor access, including denial of owner-only reports to Contributor, and current session/MFA enforcement.
- Compare mobile/desktop light/dark layout and navigation to the existing design contract; check media playback, search, Copas, and upload. Measure browser/network performance before claiming faster results. Browser fixture passes are not production measurements.
- Verify GA4 separately from the OOTD event counters; do not call clicks sales or attributed conversions.

## 4. Security and performance review
- Keep RLS enabled and private tables/buckets private. Security-definer reports require existing owner checks; public login-mode lookup intentionally returns a single boolean. Review grants and real access boundaries, not just linter labels.
- Review Supabase advisor findings in context. Do not drop indexes based solely on unused-index warnings or move an extension without dependency review. Review leaked-password protection in Auth dashboard against plan availability. Record remaining warnings and remediation.
- If rollout fails, stop subsequent stages. Record error, migration/function versions and actual affected receipts. Restore compatible code only with a checked schema plan; do not delete live drafts, reset tickets, or blindly roll back migrations.

## P3 regression coverage
The not-yet-deployed Journal refresh validation explicitly parenthesizes JSON text extraction and safely rejects non-array product lists. Tests must exercise the actual claim/finish before staging the MP3 and swapping the article, rather than seeding an already-valid candidate. Noncommercial content validation inspects the whole narrative, including any attempted affiliate suffix. The commercial formatting pipeline remains separate.
