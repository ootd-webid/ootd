# P1 runtime consolidation (stage A)
Canonical production runtime: Cloudflare Worker ootd, static React storefront, Studio React, Supabase Auth/RLS/Storage/Edge Functions.
- Public and admin builds no longer need the Next Link shim. Build fails if Next runtime code is included.
- Shared catalogue types and theme are independent of the legacy server module.
- Production typecheck and browser regression run independently of the legacy Next compatibility job. Both still run on push/PR; existing Next smoke checks and Lighthouse baseline retained, not passed off as production metrics.
- Unreachable Studio Outfit Set editor and its exclusive model/tests are retired; legacy Next outfit routes and public compatibility links, SQL migrations, media and database tables retained. No data deletion.
- Next.js still installed for compatibility; dependency removal and retirement of remaining legacy routes are separate subsequent work, after equivalent Worker tests exist. No DNS or hosting changes.

## Stage B — retire duplicate administrator runtime
Removed the Next admin/login tree, proxy, server auth cookie adapter, server-only login limiter and legacy CSP helper. Fixed-destination compatibility redirects remain for legacy Next URLs; the production Worker continues to reject admin paths on the public host. Existing public legacy Next routes and server dependencies remain until equivalent public tests and dependency lockfile retirement. Production browser regression now verifies Studio login headers, keyboard skip link, password field and responsive themes at 360/768/1280px. Legacy admin redirect tests replace retired login checks. No changes to Supabase schema, RLS, native Auth settings, secrets, or Cron. Rollback is via previous Git commit; do not re-enable a parallel administrator runtime casually.

## Stage C — shared theme bootstrap (increment 1)
The static storefront, Studio build and retained Next layout use one pre-paint theme bootstrap and storage key. Tests exercise stored dark/light/invalid preferences and unavailable storage. No runtime dependencies, database schema, authentication policy, or hosting configuration changed. Remaining legacy route/dependency retirement requires a separate compatibility audit.

## Stage D — retired SSR dependency (increment 1)
Remove the former Next admin cookie adapter dependency `@supabase/ssr` and its now-unreferenced `cookie` dependency from the manifest and lockfile. Keep `@supabase/supabase-js`, Next public compatibility routes, and both CI jobs. Validate with reproducible npm ci, audit, typechecks, tests, builds and browser regression before merging. No database, DNS, or authentication-policy changes. Full retirement of Next still requires an explicit public-route parity review.

## Final consolidation
The parallel Next runtime and related server routes, obsolete analytics and media helpers, Next-only SEO, and unreachable dependency graph are retired. Cloudflare storefront, Studio, Supabase Edge Functions, all SQL migrations and GitHub Pages informational preview remain. Legacy product/category/outfit links redirect to the canonical query routes; public admin paths stay blocked. Browser accessibility and responsive catalog checks now exercise the active React build/components. The old Next Lighthouse baseline is retired, not represented as production evidence. Database tables and storage are deliberately retained; no destructive migrations. Verify the full CI and production deployment separately before closing P1.
