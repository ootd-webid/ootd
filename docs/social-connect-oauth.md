# OOTD Social Connect — OAuth architecture and implementation contract

Status: core OAuth, health and recovery functionality deployed as of 7 December 2026; optional comment permissions remain subject to provider consent. Owner-approved product direction: replace routine copy/paste token handling with provider authorization from Studio, preserve manual recovery. Existing connection and publication behavior must remain operational until verified replacement.

## 1. Existing system and scope

- Studio → Pengaturan → Integrasi already centralizes the Meta connection and independent Threads connection. Retain this destination; no additional top-level menu, no separate login for Studio.
- `supabase/functions/ootd-social/index.ts` validates the fixed Meta app, Facebook Page and connected Instagram professional account with debug_token and identity checks; it converts a suitable user token to a Page token via me/accounts. Existing publication workers consume a Vault-backed {token, appSecret} credential.
- `threads.ts` and `threads-adapter.ts` validate the Threads app, account, required publishing scopes, expiry and identity; revision-checked Vault writes and automatic refresh before expiry already exist.
- Production cron already runs social draft/publish, Threads plan/publish every minute and Threads insights every 30 minutes. Insights success is not a full account health check. Do not replace these jobs or change calendars.
- Meta's current public store RPC does not accept an expected revision. Add a guarded compare-and-swap write path before OAuth activation. Threads already has one.
- Maintain existing API version, publisher, media conversion, container checkpoints, uncertain-send lock and account allowlists. No migration to Instagram-only login in this project phase.

## 2. Owner experience

One compact screen, shared warm rose/light/dark Studio design tokens, responsive single-column cards on mobile, existing layout and owner access:

1. Facebook: OOTD, live account state, primary Hubungkan / Hubungkan ulang using Meta authorization.
2. Instagram: @ootd.web.id, linked to the same Facebook Page token; show shared connection and its own permission/readiness checks, not a second independent login button.
3. Threads: @ootd.web.id, independent Hubungkan / Hubungkan ulang using Threads authorization.
4. Pemeliharaan koneksi: last verified WIB time, expiration/data-access expiry if available, next check, refresh outcome; distinguish expiry not supplied from guaranteed permanent validity.
5. Diagnostik: missing required or optional permissions, account mismatch, recent sanitized provider codes, health and publishing readiness shown separately. Display statuses valid, needs_reauth, permission_missing, temporarily_unavailable, disconnected, checking. Never claim a post was published merely because token validation passed.
6. Konfigurasi lanjutan (collapsed, Owner only): fixed app IDs, masked App Secret replacement, Meta Business Login configuration ID if applicable, registered redirect URI with copy action, manual token recovery form, last configuration verification. Never show a saved secret or token. Connecting does not disconnect the existing account first. Disconnect requires explicit confirmation and disables that provider's publishing per existing rules; it does not revoke or remove other accounts without permission.

## 3. Provider contracts

### Facebook + Instagram (current Facebook Login path)

Use the app's supported Facebook Login for Business configuration / authorization-code flow. Verify exact available login configuration, permissions and access level in the owner's Meta dashboard; do not assume a public production App Review approval. Use fixed provider endpoints and redirect allowlist. Exchange authorization code server-side with app credentials, obtain a long-lived user token when supported, obtain the OOTD Page token via /me/accounts, verify the linked Instagram ID. Call existing validate() on the candidate and compare against fixed APP/PAGE/IG before atomic storage. Preserve the existing Page-token format used by scheduledPublication. Existing required publisher permissions: pages_manage_posts, pages_read_engagement, instagram_basic, instagram_content_publish; include pages_show_list for discovery and any required dependencies verified against current provider docs. Optional comments/insights require separately reported supported permissions (including instagram_manage_comments where the existing worker needs it). Never silently require unrelated broad scopes. Facebook token types differ: not all support silent renewal; prompt reauthorization on expiry, revocation or loss of required permissions. Do not promise a permanent or refreshable Page token. Keep data-access expiration separate from token expiration.

### Threads

Use the official Threads authorization-code flow. Exchange code at graph.threads.net/oauth/access_token (POST, grant_type=authorization_code), exchange the short-lived token at /access_token (grant_type=th_exchange_token), validate app/user identity and scopes with the existing app-authenticated debug/me checks, then commit through revision-checked ootd_threads_store. Required scopes threads_basic and threads_content_publish; threads_manage_insights and any implemented reply scopes are optional and displayed separately. Preserve independent Threads app credentials and account ID; do not reuse Facebook token or secret. Long-lived token renewal uses /refresh_access_token (grant_type=th_refresh_token) only when eligible and before expiry. Reuse existing seven-day renewal window and rate limit; expired/revoked token requires user consent again.

### One-time Meta Developer setup

Use existing apps, not new duplicate apps. Owner registers exact HTTPS redirect URIs, verifies Login use cases, selects approved permissions / Business Login configuration when applicable, and enters App Secret once if no reusable configured secret exists. App ID/Secret creation/rotation, business verification, app roles, App Review and consent cannot be bypassed from Studio. The existing stored app secrets may be reused only inside the backend after validation; never expose them to UI or logs.

Proposed callback route (not live until deployed): `https://studio.ootd.web.id/integrasi/oauth/callback`. Register the exact route in both provider configurations only after implementation. A dedicated route must support full page navigation and preserve the Studio session. Use provider-specific fixed callback routes if the deployment or provider requires them. Do not permit arbitrary redirect URIs or return URLs.

## 4. Security and lifecycle

- Keep existing Owner + security-session verification for all configuration, connect initiation and finalization. The OAuth login authorizes social accounts; it must never grant Studio login or a role.
- Generate cryptographically random single-use state (at least 256 bits), store only its hash in a private service-only table with provider, owner user ID, initiating session binding, expected connection revision, fixed redirect URI, creation/expiry (10 min). Consume atomically once; reject missing, mismatched, expired, replayed, wrong-provider, wrong-owner or stale revision states. Rate-limit initiation and exchange per owner/provider.
- Callback receives authorization code, not token. Dedicated first-party route removes code/state from visible URL/history immediately, uses no-store/no-referrer and no third-party analytics. Finalize through authenticated Owner API (or server-bound equivalent with verified session). Never persist authorization code in localStorage, logs or analytics. Use PKCE where supported by the chosen provider flow, not as a substitute for state/session checks and confidential server credentials.
- Secrets are write-only in the UI and separate provider application configuration lives in Vault (service-only RPC). Never send stored tokens, app secrets, debug response bodies, auth codes or signed media URLs to browser. Allowlist provider origin; no redirects; timeouts and bounded retries. No credentials in GitHub, client bundle, query logs or event history.
- Exchange and validate candidates completely before committing; transaction compare-and-swap against existing connection/config revision so manual replacement, refresh, or disconnect during OAuth cannot be overwritten. Preserve valid old credentials and publication enable flags on any failure/cancel. Account mismatch always fails closed.
- Store metadata and a bounded audit history with actor, provider, event, timestamps, safe code/subcode/category and validated trace ID only. RLS on exposed tables and no anon/authenticated direct access; use existing service-only boundary. No new public secret-reading RPC. Do not expose service role keys.

## 5. Health and publication recovery

- Add independent 12-hour health check (00:00 and 12:00 WIB) for configured providers, using exclusive claims, timeouts, per-provider backoff, and safe diagnostics. Keep last known good identity and separate current health state; transient 429/5xx must not destroy or invalidate a working credential.
- Notify Owner in Studio if missing required permission, token/data access expiry approaching, or reauthorization needed. Check on demand. Use existing Threads refresh worker instead of duplicate renewal scheduler. Avoid bumping connection revision for read-only health metadata; real credential change increments it.
- Pause only affected provider when confirmed invalid, while retaining drafts and schedules. Preserve other providers. After successful reconnection, resume future scheduled posts. Past missed drafts: separate owner-confirmed recovery queue; only known pre-send failures can be safely requeued according to existing guardrails. Never auto-replay uncertain/public-sending/published receipts. Reconcile actual provider status and recent posts before any approved recovery.
- OAuth is not a remedy for Meta HTTP 500 with valid credentials. Keep publication diagnostics and media-specific recovery separate.

## 6. Implementation sequence and gates

P0 — inventory app setup, exact redirect, approved scopes; establish additive migration for state/config/audit and revision-checked writes, RLS/grants, unit/SQL tests. No token migration or disconnect.
P1 — implement Threads authorization, exchange, validation, atomic commit, connect/reconnect UI and manual fallback; test consent cancel, expired/mismatched state, wrong identity, stale revision, token refresh. Owner authorizes only after staging verification.
P2 — implement Meta Facebook Login for Business flow, Page/Instagram identity and permissions; reuse existing publisher-compatible credential representation. Verify provider-specific configuration and consent. No switch to separate Instagram token.
P3 — health checks and notifications, safe missed-draft recovery and diagnostic history. Preserve existing scheduling, insights and refresh jobs.
P4 — CI typecheck, tests, Edge build, isolated DB authorization tests and responsive browser tests (mobile/tablet/desktop, light/dark). Test no browser secret, replay, cross-provider substitution, expired session, concurrent rotation, wrong Page/IG/Threads account, cancelled login, temporary provider failure, denied scope, refresh and reauth, no schedule changes, uncertain send never replayed.
P5 — deploy additive migration, then Edge code, then Studio, with OAuth feature flag disabled until configuration validated. Test actual owner consent for both providers, read-only identity and scopes, live token debug and one expressly authorized publication per type (no unsolicited public tests). Record actual deployment/CI and owner verification, not merely merge. Roll back OAuth feature flag or previous code without dropping current credentials or existing queue.

Acceptance: routine reconnection takes one provider login/consent and returns to Studio without copying tokens or secrets. New token validated and stored only after correct account confirmation. Existing valid credentials work during cancellation/failure; no publication duplicates or modified recurring schedules. App setup exceptions are clearly surfaced, not hidden.

## Provider references

- Meta official Threads API collection: https://www.postman.com/meta/threads/documentation/dht3nzz/threads-api
- Threads long-lived exchange: https://www.postman.com/meta/threads/request/34203612-e19a804d-ed93-45cd-82f8-7b8110a60744
- Threads refresh: https://www.postman.com/meta/threads/request/34203612-7a45f35b-0646-4d4e-ace7-5b32ad56f327
- Meta debug token: https://developers.facebook.com/docs/graph-api/reference/debug_token/
- Facebook user accounts: https://developers.facebook.com/docs/graph-api/reference/user/accounts/
- Meta error handling: https://developers.facebook.com/docs/graph-api/guides/error-handling
- Meta Business Login flow: https://developers.facebook.com/docs/facebook-business-extension/fbe/get-started/business-login/

Verify the exact app-specific permissions, login configuration, redirect requirements and endpoint version against the existing app dashboard before writing provider integration code. The proposed URL and scopes are an implementation contract, not evidence that Meta configuration is already complete.

## Implementation increment: OAuth foundation
Additive state migration with fixed redirect, hashed session/state, ten-minute expiry, three starts per owner/provider per ten minutes, one-time claim, revision check, RLS and service-only grants. The Meta CAS wrapper reuses its current Vault writer under row lock. Threads exchange primitives implement fixed authorization URL, cryptographic state and short-to-long token exchange, but remain unconnected to public routes. No production changes or automatic consent. Before enabling, finish owner/session-bound actions, persistent app configuration and callback/UI, verify exact redirect and approved scopes in Meta, and validate actual user identity before storage. Provider exchange reference: https://www.postman.com/meta/threads/documentation/dht3nzz/threads-api

## Implementation increment: Threads owner reconnect
The guarded OAuth start/complete actions use the existing verified Owner API, exact Studio origin, verified session ID hash, single-use RPC, current Vault app secret, existing debug/me validation, original account ID, and revision-checked save. The dedicated Cloudflare callback serves the private Studio shell with no-referrer/no-store; browser code/state are removed from the URL and held only in memory. The UI retains manual credentials as recovery. Activation requires OOTD_THREADS_OAUTH_READY=true on the Edge runtime, the additive state migration deployed, exact registered redirect URI and approved Threads scopes verified in Meta, and the new Worker/Studio built and deployed. This increment supports reconnect using an existing Vault secret; disconnected first-time setup still uses the existing manual form pending separate app configuration UI. Do not activate before consent and staging verification. No new automatic publish behavior.

## Studio layout increment
One dedicated SocialIntegrations workspace replaces legacy integration branches in Automation and ThreadsAutomation. Account rows, dates and status share a compact responsive layout; manual credentials and disconnect actions are in one advanced disclosure. OAuth remains readiness-gated; the UI makes unavailable OAuth explicit rather than rendering a nonfunctional action. Existing APIs, Vault, schedules and publication behavior remain unchanged.

## Stage 1 — consolidated OAuth implementation
Shared state-resolved callback, fixed Meta Facebook Login code flow (classic scopes or explicit Business Login user-token configuration), existing Page/Instagram validator, Threads code flow including initial connection, separate Vault app configuration and revision checks at initiation, claim and final storage. Configuration validates application credentials and can reuse the existing secret entirely server-side. Owner-only UI presents fixed App IDs, redirect URI, optional Login Configuration ID and write-only secret. Existing publication credentials are unchanged until successful provider consent and verified atomic storage. Enable each runtime flag only after the real app's redirect and scopes are verified. Meta Business Login must be configured for user access tokens; system-user flows are not enabled. Provider-side consent and dashboard permissions remain an explicit owner step; no live publication test is implied by CI. Stage 2 handles health/diagnostics and retry lifecycle.

## Stage 2 — reliability increment
Health is separate from credential rotation: twice daily at 00:00/12:00 WIB, plus Owner-initiated checks, with single-use 3-minute per-provider tickets, service-only status and credential revision guards. Ambiguous provider failures remain attention warnings, not revocation; confirmed invalid/expired connections stop via existing connection gates without deleting credentials or disabling other platforms. Studio shows current health and seven-day expiry warnings. Existing Threads renewal (inside seven days, at most once per 12 hours) is retained and checks account identity before CAS; no simulated Meta Page refresh. Compatible media worker runs hourly at minute 17 UTC; existing 72-hour buffer, earliest-slot claim and 850 MB cap remain. Existing known-pre-send retry window stays 15 minutes; missed posts outside that window and uncertain sends are not automatically replayed. Owner-approved recovery requires fresh provider reconciliation. Deploy migration, Edge then Studio; verify live health and rendition workflow separately from CI. GitHub scheduling may be delayed and consumes runner minutes.
