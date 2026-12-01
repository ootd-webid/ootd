# P1 runtime consolidation (stage A)
Canonical production runtime: Cloudflare Worker ootd, static React storefront, Studio React, Supabase Auth/RLS/Storage/Edge Functions.
- Public and admin builds no longer need the Next Link shim. Build fails if Next runtime code is included.
- Shared catalogue types and theme are independent of the legacy server module.
- Production typecheck and browser regression run independently of the legacy Next compatibility job. Both still run on push/PR; existing Next smoke checks and Lighthouse baseline retained, not passed off as production metrics.
- Unreachable Studio Outfit Set editor and its exclusive model/tests are retired; legacy Next outfit routes and public compatibility links, SQL migrations, media and database tables retained. No data deletion.
- Next.js still installed for compatibility; dependency removal and retirement of remaining legacy routes are separate subsequent work, after equivalent Worker tests exist. No DNS or hosting changes.
