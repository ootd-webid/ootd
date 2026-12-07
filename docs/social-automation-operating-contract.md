# OOTD Social Automation — operating contract

## Schedule (WIB)
Target: Facebook 2 text editorials, 1 photo editorial, 2 product Reels; Instagram 2 editorial photos, 2 Reels; Threads 2 noncommercial narratives, 2 media products, 1 text affiliate; Journal 1 article. Current production before rollout: 13 slots, 15:00 Instagram editorial and 16:30 Facebook text added. Add Threads 13:30 only after five-slot migration verification; preserve 08:00/10:00/16:00/19:30. Facebook photo editorial needs its own rendering/queue contract and remains pending.

## Safety
- Do not replay sending/uncertain publications or comments. Provider receipt determines confirmed publication; Facebook Reel comments start only after published poll.
- One existing comment receipt per Meta publication; combine link and hashtags for Facebook Reels, retain affiliate disclosure. Separate comments/pinning require independent receipts and verified capability. No unsupported pin endpoint.
- No public test sends, no credential changes, no cross-account fallback. Keep messaging review until real inbound and permission verification.
- Stories require independent receipt, correct vertical asset and visible commercial disclosure; do not reuse caption-only disclosures. Not enabled by this change.
- Three-day planner window is not proof of media readiness. Monitor ready renditions for selected slots, not merely global job counts; maintain product rotation and no blind replays.
- Existing seasonal and Threads insight evidence are signals, not causal claims. Keep topic/product variety and avoid invented claims.
- Rollout: green CI, merge, migration verification, deploy complete edge function, confirm active version and safe config; then change schedule. Rollback uses prior version and existing four-slot strategy, never deletes sent receipts.
