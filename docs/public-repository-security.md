# Public repository security — operating checklist

Source code is public, production credentials and business data are not. A public repository is not a security boundary. Treat anything committed, logged or uploaded as potentially public forever.

## Repository controls (owner settings)
- Security > Secret scanning: inspect alerts, enable Push protection and private vulnerability reporting where available. Never copy the secret value into an issue, PR or chat. Rotate confirmed leaked credentials at the provider first, then remove them from code/history with a coordinated plan.
- Settings > Rules / Branches: protect main; require pull requests and the existing OOTD checks plus Secret history scan after the initial scan is green. Do not grant bypass to unknown collaborators. Avoid a mandatory reviewer requirement that locks out a sole maintainer; owner approval is still required for outside PRs.
- Settings > Actions > General: use read-only default token, disable Actions creating/approving pull requests unless a specific trusted use requires it, require approval of all outside contributors. Do not expose secrets or write tokens to fork PRs, or use pull_request_target to execute their code.
- Settings > Actions > Runners: remove any public-repo self-hosted runner registrations. Code uses GitHub-hosted runners only. Do not change production OIDC claims to trust forks, tags or PR branches.
- Enable free CodeQL default setup and Dependabot alerts in Security settings if supported. Dependency update config proposes bounded weekly PRs, not auto-merge.
- Inspect existing Actions artifacts/logs from when the repository was private; remove sensitive artifacts/logs via owner settings and rotate confirmed exposed credentials. New CI avoids public artifacts. Existing public copies are not revocable.

## Automated controls
Secret history scan fetches reachable refs, uses a digest-pinned Gitleaks container without network or credentials during scan, ignores repo-provided allowlists, tests its detection with a generated dummy token, and reports only success/failure. It is a complementary check, not a guarantee that all secrets are detected. The initial scan returned 20 generic matches, individually inspected at their immutable commit/file/line locations: 16 public Supabase publishable-key references and four browser-visible Cloudflare Web Analytics beacon identifiers. Only these exact historical locations and the generic detector are approved; duplicates, changed locations, new commits, and other detectors still fail closed. Never extend the review set without examining each finding; no raw values are stored in the exceptions. It does not scan unreachable commits, all historical forks, third-party copies or prior artifacts. Never publish raw scan reports.

CI and converter checks keep code tests and read-only permissions. Media workflow uses job-scoped id-token:write only on trusted main runs. Do not publish private Studio/browser evidence in public artifacts. Production OIDC issuer, audience, repository identity and workflow/ref checks remain required.

## Database and authentication
Keep RLS on all exposed tables; tables with RLS but no policies intentionally deny client access when service-only. Do not add permissive policies just to silence lints. Review SECURITY DEFINER functions for authorization guards, explicit grants and fixed search path; public login-mode status intentionally returns only a boolean. Keep publishable key distinct from secret/service-role keys. Require server-side membership and assurance-level checks; client routing is not authorization. Use a unique strong password and MFA; leaked-password protection may depend on provider plan. Evaluate extension schema changes only in a tested migration, not in production ad hoc.

## Reporting and verification
Use the repository's private vulnerability report if enabled; otherwise contact the maintainer privately. Do not disclose exploitation details in public issues.
Run complete CI and secret scan before merge; verify main workflow after merge. Do not claim production deployment solely from a GitHub merge. Review security advisories and actual Studio access regularly. No paid product required by this checklist.
