# P2 integrated audit — 2026-12-01

P1 main CI and Pages deployment passed. P2 applies bounded streaming media reads, validates video storage UUID paths, normalizes thumbnail IDs, prevents invalid/future-dated cached video entries, and revalidates category filters when available category slugs change. Regression tests cover streaming limits and path validation. No schema or authorization changes.

## Live Supabase audit
- 21 migration versions match GitHub. Both Edge Functions active (caption v13, public v3); deployment source parity not yet verified.
- Security Advisor: 5 internal RLS-without-policy notices; SQL confirms anon/authenticated lack SELECT grants. These tables intentionally remain closed. Two authenticated SECURITY DEFINER RPCs are intentional for TOTP preferences: getter scoped to auth.uid(), setter requires admin role, disabling requires aal2. Do not revoke their required execution or weaken MFA to silence warnings.
- pg_net public-schema warning: assess extension relocation compatibility with active Cron before changing. Leaked password protection disabled: review account plan and Auth dashboard setting. No unverified security configuration writes.
- Performance Advisor: catalog_activity lacks a PK; 4 unused-index notices. Preserve data and indexes until constraints, workload and statistics justify changes. Do not delete based on a single observation.
- Cron: login cleanup active, last run succeeded; market daily active at 19:00 UTC (02:00 WIB), no run recorded at audit time. Verify first run and Gemini results.

Cloudflare live storefront and Studio login could not be verified by public URL fetch in this session. CI fixtures do not prove live deployment or authenticated CRUD. Full CSS/visual review and runtime workload measurements remain to be verified before declaring the audit closed.

## Final live verification — 2026-12-01
- Main commit c3e1e69 passed CI (46636770162) and informational GitHub Pages deployment (46636768234).
- Supabase deployed Edge source comparison: all 9 files byte-identical to GitHub main (ootd-public v3: 2 files; ootd-caption v13: 7 files).
- Public storefront, Studio login shell and sitemap fetched successfully through TinyFish; sitemap has 8 URLs. Browser QA run bd7747c2-4ba7-42a9-9f2d-8cc061f67435 confirmed desktop hero blend, all three thumbnails loaded, navigation and filter controls, and login shell. Exact deployed Git SHA, live mobile layout, authenticated Studio CRUD and video playback not verified; CI browser fixtures cover responsive layout, not real account acceptance.
- Three public products; zero meet 30-day first publication criterion. Market cron enabled (19:00 UTC), no recorded run yet. Do not manufacture an AI result or bypass age gate.
- pg_net extrelocatable=false; preserve Cron dependency rather than force relocation. TOTP RPCs deny anon EXECUTE and are intentionally callable by authenticated users with account-scoped checks. Leaked-password protection remains disabled; enable through Auth settings if supported by project plan. No security policy weakened.
- CSS review: five stylesheet files inspected; removed seven obsolete rules for retired best badge and outfit list grid after checking active components and informational previews. Retained outfit detail and responsive styles. No claim that all remaining selectors are dead-code-free.
