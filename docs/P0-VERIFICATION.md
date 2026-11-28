# P0 verification

- Persistent database rate limiter: rolling 15-minute window, maximum five valid-form login attempts per normalized email HMAC (successful attempts also count). Sixth request denied in a rolled-back SQL test.
- RPC executable only by service_role, invoker security, private RLS-enabled storage. Server action fails closed if configuration or RPC fails. Supabase Auth native rate limits remain necessary for direct API access. Set a separate random 32-byte or longer LOGIN_RATE_LIMIT_SECRET and SUPABASE_SECRET_KEY in server environment; do not expose them to browsers.
- Create initial admin via Authentication > Users (owner-confirmed email), set trusted app_metadata role=admin, disable public signup; no password is committed. Rotate credentials if necessary. Test login and logout after configuration.
- Local network blocked npm registry and GitHub DNS; build and lockfile generation cannot be claimed complete until CI runs. CI uses npm install until lockfile exists; commit generated lockfile then switch to npm ci.
