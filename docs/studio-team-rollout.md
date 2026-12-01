# Studio team rollout
## Applied backend
- Supabase migration 20261201141208_ootd_studio_team_access (recorded in remote migration history).
- Edge functions ootd-team v1 and ootd-caption v14 deployed from branch source.
- Post-migration snapshot: 3 existing products; 22 pre-existing audit events preserved; affiliate URL aggregate fingerprint unchanged. Owner UUID verified against existing confirmed account.
- Isolated PostgreSQL tests cover Owner, member, cross-product write denial, storage ownership, forged audit denial, session revocation, hard-delete audit preservation and unchanged affiliate URL. Live database read-only verification used simulated claims for the existing Owner, not an interactive login.
## Operation
Owner is ootd.web.id@gmail.com; authority uses a server-side immutable UUID. To manage the team, authenticate with TOTP (AAL2). Use profile > Manajemen tim > + Admin. Share the one-time invitation only privately with its intended recipient. The recipient sets a password, logs in and completes MFA per their account setting.
Disabling an account retains activity; old sessions are revoked. Product edit and storage write restrictions apply server-side. Legacy products with no creator are Owner-managed.
No public signup form; only an explicitly provisioned role=admin account can access Studio. Verify the separate Supabase Auth public-signup setting in the dashboard (not exposed by the connector). Do not enable public registration for Studio.
Copy uses the stored affiliate_url verbatim, no redirect, UTM, shortener, or extra parameter. Clipboard events are client-reported activities, not validated external clicks or commissions.
## Release verification
Confirm final GitHub CI and Cloudflare preview, merge only when green, verify deployment for main and test the real Owner login and first invitation with a consenting test member. A live invitation is not sent by automated tests.
