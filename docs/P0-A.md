# P0-A: build and dependency audit

- Next.js 16.4.6 and React/React DOM 19.3.1 are pinned to current stable versions observed on 2026-11-28. Verify with npm audit and the actual install; do not assume a clean transitive dependency graph.
- Node.js 22; generate Next.js types before TypeScript checking.
- CI creates the initial lockfile using npm, installs with npm ci, then runs dependency audit (high severity gate), typecheck, unit tests and production build. A dedicated trusted branch push job commits the actual generated lockfile only after those checks succeed. No write permission is given to pull request jobs.
- Local execution cannot reach registry.npmjs.org or github.com (DNS EAI_AGAIN). CI logs and committed lockfile are the acceptance evidence; do not mark P0-A complete until checked.
- Once the lockfile is committed, remove the temporary bootstrap job and require npm ci without fallback.
