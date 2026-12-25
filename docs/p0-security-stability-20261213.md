# P0 — Security and operational stability (2026-12-13)

## Live baseline
- All 72 public base tables have RLS. No client table or column grants on policyless public tables.
- The anonymous SECURITY DEFINER exception is the read-only Studio login-mode flag. Exposed definer RPCs use an empty search path. Owner-only reports and settings use the server-side owner check, which verifies the current database-backed account, session, role and configured MFA requirement.
- Invalid-session requests for owner, analytics, operations, login-mode and authenticator controls were rejected in a read-only transaction. Repeat with `tests/p0-live-security-contract.sql` against the live project using an authorized connection.
- 27 active cron jobs, zero recorded failed runs in the preceding 24 hours and no exact duplicate active schedule/command pairs. These are database scheduler receipts, not proof that every external publication succeeded.
- Drive archive: 35 synchronized products, zero pending or error rows. Database backup receipts for December 12 and 13 are ready. Actual restore has not been tested.
- Do not add permissive policies just to clear RLS-with-no-policy informational notices. Do not revoke intentionally required RPC grants or relocate pg_net without dependency and authorization tests.

## Story recovery
The Facebook 19:00 WIB Reel Story on December 13 has an acknowledged provider post ID but no confirmed published receipt. The December 12 equivalent has an uncertain network outcome and no provider post ID. Do not resend either automatically.

The existing Meta health worker reads the Page's Story list with the exact saved provider post ID and explicit PUBLISHED status. Extend it to recover all uncertain rows with an acknowledged provider ID, including interrupted confirmation workers, not just the receipt-pending error code. Require the same queue, draft revision, provider ID, state and update timestamp when writing a receipt. No additional public POST, cron or paid API.

## Release gates
- CI must pass before merging. Deploy the updated ootd-social Edge Function only after the code checks pass; verify deployed version and a real read-only health run.
- Keep unknown Story outcomes uncertain when provider evidence is absent or expired. Do not mark a publication successful from a cron receipt alone.
- Retain the current schedules, media, MFA settings, access permissions and UI. No database migrations are required for this change.
- Follow up: test backup restoration in an isolated environment; review non-exact cron overlap and external HTTP failures separately.
