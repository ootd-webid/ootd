# P0 decisions

- Next.js App Router, TypeScript, npm lockfile and read-only CI. CSS tokens match the supplied prototype; no additional palette or font.
- Public storefront uses anonymous Supabase client (no cookies/service secret), cached data and ISR at 300 seconds. P1/P5 writes must invalidate the storefront tag and public path after successful changes; do not cache admin queries.
- Manual theme only, default light, localStorage with graceful failure and constant early bootstrap shared across routes. Admin CSP authorizes its exact hash; admin remains dynamic and no-store.
- Brand and hanger reusable; split styles by tokens/base/storefront/admin. No inactive filter buttons or mock catalog records: product features are P1/P2.
- Auth checks owner email and trusted app_metadata role, server guards plus proxy, atomic 5-attempt/15-minute limiter, secure cookie cleanup. Initial account, hosting secrets and native Auth settings require confirmation and live configuration. MFA optional pending owner decision.
- Four remote migrations are canonical; do not reapply recorded migrations. Private fashion-images storage; signed delivery in P1/P2. Cron removes stale limiter rows; existing indexes retained for future features.
- Remaining P0 acceptance: real owner login/logout, hosting environment, public data revalidation with real settings, full visual/admin browser and production performance measurements. No deployment target has been confirmed.
