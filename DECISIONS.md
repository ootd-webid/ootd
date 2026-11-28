# P0 decisions

- Next.js App Router and TypeScript; CSS variables preserve the supplied prototype tokens. No Tailwind required.
- Existing remote migration is canonical; do not reapply it to the existing database.
- Auth is server-only Supabase SSR with trusted app_metadata.role=admin and route-level plus server layout authorization. No public signup UI, no mock credentials. Owner email and initial password are not assumed; provision via Supabase dashboard. Disable public signup in dashboard.
- Private fashion-images storage; signed image delivery is P1/P2.
- Public storefront foundation intentionally shows empty catalog; no demo products or fake analytics. Product management, filters and click tracking are later phases.
- Remaining P0 acceptance: configure publishable key, install and lock dependencies, verify production build, enforce exact five attempts per 15 minutes using persistent rate limiting, verify login/logout with provisioned admin and responsive visual tests. Hosting not selected.
