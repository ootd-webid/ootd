# Actions budget audit

Target: at most 1,500 standard Linux runner minutes per UTC calendar month if the repository becomes private. This repository's visibility and the account's real billing allowance must be checked separately.

From an authenticated GitHub CLI session (`gh auth status`) with Actions read access, run `npm ci` once and `npm run actions:budget -- 2026-12` (or omit the month for the current month). This command is read-only, runs locally, and schedules no additional workflow. It lists workflow runs by UTC creation day and all their job attempts, rounds individual completed standard Linux runner jobs up to whole minutes, and reports totals by workflow and event. Skipped jobs and cancellations before runner assignment are excluded. Incomplete data, unrecognized runners or API failures prevent a complete estimate. Reruns of runs created in a previous month are not included; compare against GitHub Billing usage before relying on an allowance. Public repository standard hosted runner usage may not be billed. The warning starts at 1,200 estimated minutes; the limit is 1,500. No jobs or deployments are cancelled by this audit.

Exit codes: 0 complete within target; 1 invalid input or invocation error; 2 incomplete estimate; 3 complete estimate exceeds target. Never treat a partial estimate as proof of remaining quota.
