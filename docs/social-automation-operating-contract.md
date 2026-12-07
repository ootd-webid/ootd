# OOTD Social Automation — operating contract

## Schedule (WIB)
Target: Facebook 2 text editorials, 1 photo editorial, 2 product Reels; Instagram 2 editorial photos, 2 Reels; Threads 2 noncommercial narratives, 2 media products, 1 text affiliate; Journal 1 article. Current production before rollout: 13 slots, 15:00 Instagram editorial and 16:30 Facebook text added. Add Threads 13:30 only after five-slot migration verification; preserve 08:00/10:00/16:00/19:30. Facebook photo editorial: when three Facebook editorial times are configured, the last time creates a photo editorial using its own queue ID and existing private JPEG renderer. Proposed 17:30 after 12:00 and 16:30 text slots. Enable only after migration, publisher deployment and CI; no extra Instagram slot. Render lease checks and JPEG validation are mandatory.

## Safety
- Do not replay sending/uncertain publications or comments. Provider receipt determines confirmed publication; Facebook Reel comments start only after published poll.
- One existing comment receipt per Meta publication; combine link and hashtags for Facebook Reels, retain affiliate disclosure. Separate comments/pinning require independent receipts and verified capability. No unsupported pin endpoint.
- No public test sends, no credential changes, no cross-account fallback. Keep messaging review until real inbound and permission verification.
- Stories require independent receipt, correct vertical asset and visible commercial disclosure; do not reuse caption-only disclosures. Not enabled by this change.
- Three-day planner window is not proof of media readiness. Monitor ready renditions for selected slots, not merely global job counts; maintain product rotation and no blind replays.
- Existing seasonal and Threads insight evidence are signals, not causal claims. Keep topic/product variety and avoid invented claims.
- Rollout: green CI, merge, migration verification, deploy complete edge function, confirm active version and safe config; then change schedule. Rollback uses prior version and existing four-slot strategy, never deletes sent receipts.

## Media buffer verification
Measure only actual upcoming queue rows in the next 72 hours. For editorial photos require the private rendered JPEG; for commercial photos require each current feed rendition; for Reels resolve the correct rendition profile (Threads may use threads_video rather than reels). Count text jobs separately. Media readiness is not publication success. Do not rewrite an already-sent or uncertain receipt to recover an unavailable asset.

## Social Intelligence & Studio
- Analytics adds an owner-only Social Intelligence section. Date range applies to delivery receipts (scheduled WIB date, elapsed slots only) and referral aggregates. Website source filter applies to product recommendations, not cross-platform delivery.
- Separate provider delivery status, website views/marketplace clicks, and first-day Threads engagement. No individual-post attribution, conversion, commission, unique visitor or Meta reach claims. Pending and cancelled are not counted in resolved delivery denominator; uncertain outcomes remain counted separately.
- Threads evidence is rolling 30 days of existing first-day measurements, minimum five samples per group and two comparable groups before suggesting a time, style or topic experiment. Do not autonomously rewrite schedules, promise causality, or manufacture hashtag trends.
- Candidate active products: at least 20 product views and 3 marketplace clicks in the selected interval/source, rank by clicks then views. These are conservative review thresholds, not inferred purchase probability. Preserve baseline rotation and human review.
- Native Facebook/Instagram engagement collectors, automatic product ranking and automatic schedule optimization remain unimplemented. Verify scopes and measurement windows before adding those. No public posting or credential changes in this analytics release.
