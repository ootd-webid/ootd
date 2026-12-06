# Public performance — first safe rollout (P0–P5)

Scope: public storefront only. No change to Studio, social automation, RLS, purchase links or media signing.

- P0: fixed same-origin first-page catalog edge cache, 30 seconds, no stale-on-error. Browser response no-store; anonymous REST projection only; private and signed URLs excluded from edge payload. Direct REST fallback retained. HTML remains no-store to avoid stale asset references after deployment.
- P1: defer CDN thumbnail source until image is near viewport; priority cards still eager. Keep existing 60s edge/30s browser thumbnail TTL until reliable cross-POP invalidation exists; no private media exposure expansion.
- P2: video cache miss streams immediately using authorized signed URL instead of HEAD plus full pre-download. Existing valid bounded browser cache hits supported; do not fill a second full-file cache on first play.
- P3: detail page queries one slug; first-page response renders even when fewer than 12 products. Keep remaining catalog retrieval to preserve search, filters, favorites and count semantics; server-side filtered pagination and index audit remain follow-up.
- P4: lazy import video cache module and avoid repeated query normalization for each product.
- P5: automated tests cover cache hit, expiry, strict allowlist, HEAD, visible rows, failures and slug lookup; run existing CI/build and connected browser fixtures. Production Lighthouse/TTFB/LCP/INP/CLS and cold/warm waterfall must be measured after deployment, not inferred from source.

Do not merge until CI passes. Additional targets (initial HTML SSR/snapshot, long-lived versioned image variants and invalidation, true server-side pagination, tighter bundle budget) require further measurement/design.

## Follow-up: mobile image candidate and initial module discovery
Phone image sizes now account for grid padding/gaps (10px per side, 10px two-column / 8px three-column gaps). At 390 CSS px and DPR 3 the 118 CSS px card needs 354 image pixels; the existing 360px derivative suffices. Larger/high-density displays still have access to the 1080px candidate. This does not recompress images or change upload/archive policies. Static JavaScript dependencies are advertised through modulepreload; lazy route/video chunks remain excluded. Browser regression coverage checks the selected image candidate and verifies preload assets resolve. No change to media visibility TTL or public/private access boundaries.
