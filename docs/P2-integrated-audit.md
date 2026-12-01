# P2 integrated audit — 2026-12-01

P1 main CI and Pages deployment passed. P2 applies bounded streaming media reads, validates video storage UUID paths, normalizes thumbnail IDs, prevents invalid/future-dated cached video entries, and revalidates category filters when available category slugs change. Regression tests cover streaming limits and path validation. No schema or authorization changes.

## Live Supabase audit
- 21 migration versions match GitHub. Both Edge Functions active (caption v13, public v3); deployment source parity not yet verified.
- Security Advisor: 5 internal RLS-without-policy notices; SQL confirms anon/authenticated lack SELECT grants. These tables intentionally remain closed. Two authenticated SECURITY DEFINER RPCs are intentional for TOTP preferences: getter scoped to auth.uid(), setter requires admin role, disabling requires aal2. Do not revoke their required execution or weaken MFA to silence warnings.
- pg_net public-schema warning: assess extension relocation compatibility with active Cron before changing. Leaked password protection disabled: review account plan and Auth dashboard setting. No unverified security configuration writes.
- Performance Advisor: catalog_activity lacks a PK; 4 unused-index notices. Preserve data and indexes until constraints, workload and statistics justify changes. Do not delete based on a single observation.
- Cron: login cleanup active, last run succeeded; market daily active at 19:00 UTC (02:00 WIB), no run recorded at audit time. Verify first run and Gemini results.

Cloudflare live storefront and Studio login could not be verified by public URL fetch in this session. CI fixtures do not prove live deployment or authenticated CRUD. Full CSS/visual review and runtime workload measurements remain to be verified before declaring the audit closed.
