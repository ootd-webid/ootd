# P1 visitor release audit — 15 December 2026

## Verified before this PR

- PRs #367 and #368 merged; both pull request and main checks successful. Existing CI includes connected catalog and Cloudflare browser fixtures, unit/type checks, security scans, and 160 KiB gzip initial JavaScript budget. Main push may reuse a successful identical PR tree rather than repeat full tests.
- Read-only live extraction through TinyFish: homepage and Journal reachable, canonical URLs correct, mobile viewport metadata present, brand identity present, public catalog shows 12 prerendered products, Journal has a 15 December entry. Manifest responds with standalone display and 192/512/maskable icon entries. Retrieval latencies observed about 2.03 s, 2.41 s and 0.99 s respectively; these are extraction durations, not browser LCP, INP, CLS or TTFB. No device emulation or real-user performance measurement was performed on production. The regular web fetch could not reach these URLs.
- Existing connected browser coverage checks 320–1920 CSS pixel viewports, two-column phone grid, saved items, media playback and cache, popup geometry, marketplace alignment, theme and discovery. Fixtures do not prove the live deployment.

## Changes in this PR

- Accessible product-specific photo link name, consistent with prerendered HTML; keyboard activation not swallowed by a prior touch swipe.
- Additional fixture assertions for automatic reveal of product 13, sentinel removal, reduced-motion preference, keyboard modal open/Escape and restored focus.
- Static build includes `ootd-build-revision` meta with validated 40-character Git HEAD when available. No new endpoint, dependency or credential. It can be compared to the merged commit on the live HTML after Cloudflare deploy. No assertion that a current production build already has this marker.

## Release gates still open

CI and merge of this PR; live build marker verification; actual browser measurements on production and representative devices including installed PWA. No redesign, cache TTL change, media recompression, public purchase action or data migration. Full server-side pagination deferred to preserve current catalog-wide filters and discovery. P0 storage/archive and publication reliability remain independent monitoring items.
