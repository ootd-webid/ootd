# P0-A: build and dependency audit

- Node.js 22; Next.js 16.4.6, React/React DOM 19.3.1, Zod 4.6.7, tsx 4.23.9 and esbuild override 0.28.1. Exact versions and transitive dependencies are recorded in npm-generated package-lock.json.
- First CI run 46104809379: install succeeded; audit found two vulnerabilities (Zod high and esbuild low), which were addressed before retry.
- Second CI run 46104861652: npm ci, audit at low threshold (0 vulnerabilities), typecheck, two unit tests, and production build all succeeded. Lockfile committed by CI in fbe6381d2dd0626e7244b9fed99aff9e73093364.
- Temporary write-enabled lockfile bootstrap removed. CI now uses read-only permissions and npm ci without fallback, followed by audit, typecheck, tests and build.
- Local environment had DNS restrictions, so evidence is the actual GitHub Actions logs, not local execution. Build does not verify live Supabase credentials, administrator login, or deployment.
