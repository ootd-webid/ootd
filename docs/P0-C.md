# P0-C — Database integrity and maintenance

Migration 20261128035859: rewrite public-table RLS SELECT policies so each role has one applicable read policy; separate admin mutations, use scalar JWT initplan with trusted app_metadata, retain existing visibility and storage rules. Private limiter explicitly denies anon/authenticated, retaining revoked privileges and service-only RPCs.

Supabase Advisor before: 8 auth_rls_initplan warnings, 6 multiple_permissive_policies warnings, 1 security INFO (private table). After: 0 security findings, 0 performance warnings, 9 unused-index INFO findings. Existing indexes are deliberately retained: foreign-key lookups, catalog sorting, analytics and cleanup will need them. Review usage again after real production traffic; no evidence of duplicate indexes.

Six additional validated checks: nonnegative sort position on categories, product images, outfit sets and outfit items; nonblank outfit title and product image URL. Six existing foreign keys retained. 41 constraints total, none unvalidated. Existing URL validation is not a marketplace-domain allowlist; enforce full URL validation when product management is implemented. Six-image cap and minimum two outfit items require transactional business rules in later stages.

Hourly pg_cron job ootd-login-limiter-cleanup at minute 17 removes rows last updated more than 24 hours ago. Active 15-minute throttling is unaffected. Tested the exact cleanup predicate in a rolled-back transaction with old and recent rows; scheduler is active, automatic execution not yet observed. Old reserve_admin_login RPC retained intentionally for rolling-upgrade compatibility; remove only after confirming no deployment uses it.

Live SQL verification (transaction rolled back): anon sees active/soldout products in visible categories, images and active sets/items only; no analytics or private settings. Ordinary authenticated role cannot write or see restricted data, including when user_metadata claims admin. Trusted app_metadata admin can read restricted records and perform category insert/update/delete. Negative position, blank title, blank image URL and orphan image are rejected. Cleanup removed expired test row and kept recent test row. No test products remained. This tests database role semantics, not a real administrator sign-in.

Migration statements were copied from the actual remote migration history; no business rows deleted by this migration. CI must still verify application build, unit tests and anonymous HTTP smoke test. Hosting/admin provisioning from P0-B remains outstanding.
