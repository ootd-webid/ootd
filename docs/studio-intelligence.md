# P2 — Intelligent Studio & Analytics

## Strategy panel
- New panel in existing Analytics, using the same 90-day date filter independently of traffic source.
- Shows the saved target, recorded plan distribution, next 72 hours, and matching publication receipts. Plans and receipts do not establish that final caption followed the plan or that it drove engagement/sales. Missing data is not a measured zero; no invented retrospective classification.
- Owner can change each channel's integer targets (sum 100, MOFU >=10, Journal BOFU=0). Confirm before save; optimistic revision prevents stale updates. Existing slot plans, scheduled media, and publication settings remain unchanged. The planner shares the original channel lock and keeps compatible stage/media rules and max two BOFU in a row.
- Draft refresh aggregate distinguishes queued/generating/candidate/applied/failed/cancelled and media readiness. No action to replay old sends or force a refresh.
- Report and save RPC enforce existing live Owner/session/MFA checks. Anonymous and Contributor access denied; table has no browser grants. No extra Auth roles.
- Team list: explicit Owner/Contributor labels, search and status filters. Existing invitation and enable/disable endpoints remain authoritative. Contributor boundaries are unchanged.

## Rollout
Merge only after CI. P2 migration depends on all five P1 migrations. If RPC is missing, Studio shows an explicit unavailable state while existing analytics continue. Do not install P2 before P1 production verification. No production schedule changes or regeneration by this PR. Remaining P2 scope: verify full Studio UI, add evidence-linked analytics where source revision permits, improve account activity and review flows, and audit performance.
