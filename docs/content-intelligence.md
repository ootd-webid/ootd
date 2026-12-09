# Unified Content Intelligence Engine

P1 foundation — one planned editorial intent per scheduled surface and slot. A plan is not proof of publication or the final generated content.

## Strategy
- Targets (TOFU/MOFU/BOFU): Threads 50/30/20, Instagram 40/35/25, Facebook 25/40/35, Journal 60/40/0. Targets are best effort within the existing commercial/editorial slots; changing the calendar is a separate owner decision. Plans use a rolling history and three-day forward buffer, with at most two consecutive planned BOFU slots even when planning out of order.
- Existing product slots only use MOFU/BOFU. Noncommercial slots only use TOFU/MOFU and never gain a link. Threads commercial style aligns with the chosen stage without changing the selected media. Journal remains editorial, with existing catalog reference rules.
- Persist stage, angle, topic before generation; retries reuse the same plan. Shared evergreen bank rotates angles across channels. Existing seasonal context remains in force. History checks combine recent cross-channel captions; similarity is lexical, not an embedding model.
- Scheduled Threads, Facebook/Instagram editorial and Journal AI prompts use the same validated stage instructions. Manual AI caption prompts use a compatible stage default, not an invented publication slot. New product scheduler fallbacks use the planned stage; explicitly stored captions are retained. Local Copas instant alternatives and product metadata retain their existing implementation for now.
- No modification to queued captions, ready media, Stories, publication receipts, external links or posting times. Existing drafts and historical content are not retroactively classified.
- Plan table and helper are internal only, service-role access. No new public endpoint or contributor permission.
- Deployment: merge after CI, install migration and deploy ootd-caption with new content-intelligence module. Check fresh generation claims and stage mix without replaying existing tickets or publishing tests. P0 real publication verification remains a gate before broader rollout.

## Remaining P1 scope
Provider-backed generation of scheduled commercial captions (with revision/lease-safe fallback), dynamic topic expansion, safe regeneration of existing drafts after P0 real publication checks, full shared Copas/catalog generator integration and actual funnel outcome analytics. Ratio controls belong to P2. Shopee Video remains manual Copas; no automatic publishing assumption.
