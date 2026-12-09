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


## P2.2 — Operational evidence and action center
- Ringkasan adds a prioritized receipt-based action center, covering the preceding seven days and next 24 hours (30 highest-priority rows). Ambiguous sends and secondary receipt problems are review-only; no replay endpoint or automatic schedule change. Future drafts without receipts are scheduled rather than falsely marked for review.
- Kalender adds per-date cross-channel content, planned funnel, publication receipt, Story/comment status and current narration audio status. Ready asset references must exist; a published social receipt needs a remote ID. Missing draft slots and broader readiness stay in the existing readiness report. Journal distribution remains in its existing panel. Date range is bounded +/-90 days, with 200 displayed rows and exact totals.
- Team activity is on demand, 30-day recorded event counts joined in the client to the existing authorized team list. No fabricated productivity scores or permission changes; 500-account cap is disclosed.
- Funnel evidence uses only applied regeneration candidates whose caption (and Threads topic) still matches, joined to the same planned slot and publication/sample remote ID. Meta uses recorded 24–28 hour reactions plus comments; Threads uses the existing first-day views. Show means only after five measured samples per channel/format/stage/angle group. These are descriptive associated plan groups, not final-stage classification, sales, causal performance or proof of hashtag efficacy. Legacy/unlinked posts are not classified. Existing audience, format, topic and product recommendations remain in Social Intelligence.
- Owner-only read RPCs, bounded queries, no new publication/media actions. Existing pages tolerate undeployed RPCs. Install only after P1/P2.1, with the existing deployment gate. P2.3 remains final Studio UX/performance and integration audit.


## P2.3 — Studio experience and integration
- Keep Ringkasan, Produk, Konten, Analitik and Pengaturan navigation unchanged. Action center is prioritized on Ringkasan; repeated receipt counters live only in the date-specific calendar. Infrastructure readiness remains a distinct section, with seasonal research collapsed by default. Analytics begins with website metrics, then detailed reports; the strategy section remains independent even when website metrics fail.
- Only owner category/storefront editors request global category/settings data. The security and membership checks are unchanged for all actual operations. Each other workspace owns its reads.
- Shared read-only polling uses one in-flight task per mounted report, a 60-second minimum interval between starts, no hidden-tab timers, and refresh on return when due. Unmount removes timer/listener; in-flight results remain guarded by each component. No credential cache, mutation retry or scheduler change.
- Preserve last valid website report during same-filter refresh; do not display old-date/old-channel data after filters change. Daily agenda refreshes Meta and Threads together, independently handling each failure and preserving WIB date boundaries. Never label an uncertain Threads send as ordinary processing.
- Keep brand tokens, light/dark themes, keyboard focus and responsive layout; test 320/390/768/1440 widths using existing browser harness and populated fixture responses for the P2 monitor and strategy. Synthetic data is not production evidence.
- P2.3 has no DB migration. Production P1 and P2 RPCs still depend on the ordered rollout after P0 receipts are verified. CI, real logged-in Studio testing and actual performance measurements must be confirmed separately; no unmeasured speed-up claim.
