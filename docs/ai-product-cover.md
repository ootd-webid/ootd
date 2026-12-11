# OOTD Lookbook — active catalog and social-photo contract

## Catalog
- The only current catalog generation pipeline is `catalog-lookbook-v1`. Earlier square/legacy catalog versions are historical records, never reused for new catalog work.
- The owner can request a Lookbook job or restore the original gallery. The minute scheduler serializes jobs, uses bounded source review, and rejects stale versions, missing references and retired pipelines. Existing successful Lookbooks are not regenerated merely for compression.
- Each Lookbook is generated from a genuine original product reference. A second photo is made only when the source review confirms a distinct original colorway and the gallery has room. No invented colorway. The two editions use distinct premium art direction; the output is a native square.
- The gallery transaction installs validated Lookbook images at positions 0 and 1 (or 0 alone) and retains all original product references. Historical generated files are not erased by a gallery swap.
- The 60-image gallery capacity includes generated covers. Preserve one or two available slots; do not truncate originals.

## Storage and quality
- Native AI WebP is archived as a private master for each edition, separate from the original product photos. The generator uses native output compression 90 for new Lookbook sources. Exact master bytes and 1080/360 derivative bytes are read back before installation.
- Delivery targets are 40–80 KB (360px) and 120–250 KB (1080px), not hard quality limits. The encoder prefers high quality; a lower quality candidate is accepted only when sampled local gradients and per-channel pixel error pass conservative checks. Record bytes, quality, target and exception in job verification metadata. Separate transport ceilings still apply.
- Catalog cards, SSR and signed fallback serve only the 360px image. The full 1080px image loads on detail/viewer open. Gallery tiles stay small and lazy. Keep `srcset` and `sizes` consistent; do not add a full-detail candidate to a grid card. Consider an intermediate derivative only with actual DPR/visual and free-tier budget evidence.
- Existing small derivatives are retained without repeated lossy encoding. The verified Drive archive can hold native masters; a derivative is never relabeled as a lost native original.
- The worker checks geometry and byte integrity locally. This is not a paid visual judge or proof of perfect semantic product fidelity. Inspect images with embroidery, text, distinctive colors and textures visually.

## Product social media
- Scheduled Facebook, Instagram and Threads product photo posts use only a current Lookbook 1080px source. Rotate by channel. Never use 360px thumbnails or independently generated legacy cover variants as product-photo fallback.
- The existing rendition worker creates compatible JPEGs and prioritizes scheduled work. Current Lookbook images are also prewarmed and retained, within the existing storage budget. Unsent future stale photo drafts can swap only to a current source with a verified JPEG receipt; preserve caption, schedule and product identity. No mutation of sent, uncertain or in-flight publications.
- Editorial narrative cards, video Reels, and unchanged Story delivery keep their own media policy. The explicit owner-requested independent portrait/vertical cover tools for manual use are separate, not part of the scheduled Lookbook photo pipeline.
- No secret keys or direct Storage metadata mutations are needed to generate a rendition. Use the worker's established claim/finish path.

## Release checks
Run unit, Edge typecheck, database and browser regression tests. Use the live network audit for mobile/desktop actual response body and Resource Timing; inspect visual sharpness separately. A merge/build is not by itself proof of successful generation or social readiness. Audit actual active gallery coverage, archived masters, ready renditions and unsent draft references before declaring a migration complete.
