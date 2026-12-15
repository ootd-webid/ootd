# Visitor performance — P1 incremental rollout

Preserve the existing visual identity, responsive grids, detail and video modal, purchase links, media quality and public access policy. Changes are intentionally small and testable:

- Decode pool shares identical resolved image URLs across foreground gallery/fullscreen and adjacent-photo prefetch, with eight retained entries, 60-second lifetime and at most two speculative loads. Errors are not retained. No new durable image cache or visibility TTL.
- Limit background complete-body video cache fills to one at a time per page. First playback remains streaming, same-video requests deduplicate, and the existing 150 MiB/24-hour cache policy is unchanged. Another playback may retry a skipped fill.
- Related-product ranking uses declared color families as a small tie-breaker, below curated pairing, audience/category and photo availability. No inferred style tags, private user data or new external service. Detail-only recommendations still use existing bounded candidate retrieval.

Verify CI, connected catalog and video browser regression, then verify Cloudflare production separately. Compare cold/warm gallery and video network waterfalls at phone, tablet and desktop breakpoints before claiming measured speedup. Remaining P1: broader accessibility/responsive audit, conversion journey, pagination and measured performance budgets. No paid API or infrastructure additions.
