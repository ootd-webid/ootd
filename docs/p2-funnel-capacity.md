# P2.3 — Capacity-aware funnel rotation

Production audit at the start of this update, based on stored plans in the rolling 14-day historical and 72-hour upcoming window (not confirmed published content):

| Channel | Owner target T/M/B (%) | Editorial slots | Commercial slots | Planned T/M/B |
|---|---|---:|---:|---|
| Facebook | 25/40/35 | 27 | 17 | 11/18/15 |
| Instagram | 40/35/25 | 18 | 23 | 15/15/11 |
| Threads | 50/30/20 | 17 | 27 | 17/16/11 |
| Journal | 60/40/0 | 8 | 0 | 5/3/0 |

No three consecutive BOFU plans observed in the audited period. Threads cannot reach 50% TOFU with only 17/44 editorial plans, or 38.6% of the observed capacity. Those counts may be incomplete while future slots are still being assigned. Do not change owner target settings or the publication calendar to force the percentages.

For an unassigned slot, include its kind in the existing rolling-window counts. Calculate expected TOFU = min(requested TOFU count, editorial count), expected BOFU = min(requested BOFU count, commercial count), and expected MOFU = total minus both. Choose the eligible stage with the largest deficit to these achievable counts. Explicit zero target for TOFU or BOFU remains respected; MOFU remains the safe residual. This is a capacity-aware heuristic, not a forecast of future schedule mix or a guarantee of an exact percentage. Keep stored plans unchanged on retry, preserve current per-channel transaction locks, angle/category rotation, and the two-BOFU run guard. Fix nearest-predecessor ordering when two surfaces share a timestamp: the preceding array must use descending slot AND surface ordering consistently. No historical plans, queued captions, schedules, owner targets, publication receipts, or website design are mutated.

CI tests cover a synthetic infeasible Threads target, immutable assigned plans, zero-weight stages, simultaneous surfaces, reverse insertion, noncommercial Journal, and private grants. Release gate: isolated SQL and full CI, then merge and apply the exact staged SQL once as a recorded migration. Record the database-generated migration version in the repository. Production plan outcomes still require verification on future new assignments; no additional provider calls or paid services.
