# Studio multi-admin rollout (draft)
This branch delivers a first-stage account menu and non-blocking clipboard activity hooks, and stages an additive SQL review script. It is not a completed multi-admin rollout. Do not merge or enable another admin until the following are implemented and tested.
- Owner is ootd.web.id@gmail.com. Keep role authority server-side (never user_metadata).
- Owner-only provisioning, secure activation/reset, live membership revocation and backend authorization across catalog, storage, settings, caption/market functions.
- Restrict regular admins to their own product writes and activity/statistics; preserve existing product authors and anonymous legacy history. Current policies grant all role=admin broad access; UI filtering is not a security boundary.
- Retain historical audit after hard deletion (current FK cascades). Test activity policy and copy logs with owner, regular admin, revoked admin and anon; migrate with Supabase CLI/remote migration tooling only after validation and keep migration history synchronized.
- Keep original affiliate_url bytes unchanged in all copy and purchase paths. No redirect, UTM, tracking shortener, affiliate parameter changes. Clipboard events are reported by the client and are not conversions, external clicks, or commission.
- Verify both themes, mobile/desktop profile placement, CI, database advisors, and live Studio deployment. The staged SQL is intentionally outside supabase/migrations until validated.
