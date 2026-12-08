# OOTD Brand Identity & Design System 2.0

Approved direction: OOTD — Outfit of the Deen. Slogan: **Wear Your Values.**
Positioning: curated modest fashion and practical everyday inspiration, with transparent affiliate recommendations. Do not equate dress with a person's faith or moral worth.
Source: owner-supplied ootd-brand-kit.zip and brand sheet, December 2026. The geometric lowercase wordmark, OO/TD monogram and gold dot are the source of truth; do not substitute generic luxury fonts or add decorative symbols.

## Visual tokens
Olive #2F4A3C, sand gold #C4A26B, cream #F7F5F0, ink #1D2421, terracotta #B7776B. Use olive on cream, cream on ink; gold is decorative or paired with dark ink, not small text on cream. Flat surfaces, no gratuitous gradients. Canonical tokens: app/styles/tokens.css. Geometry: lib/brand-mark.ts and app/icon*.svg. Core icons: lib/brand-icons.ts, components/brand-icon.tsx. Owner kit search, moon, home, journal; supplementary heart, camera, sun use the same 24px grid and 2px stroke.
## Interface
Compact wordmark with OUTFIT OF THE DEEN below, saved heart, theme toggle, book icon for Journal, home icon for catalog on Journal. Preserve accessible names, keyboard focus, 44px navigation targets, one visual-search action (camera/file chooser), search/filter events, mobile two-column product grid, existing routes and favorite storage. Slogan need not crowd the header. Keep product images accurate and full; do not add decorative crops.
## SEO
Full brand name, alternate OOTD, title OOTD Muslim & Muslimah | Outfit of the Deen, slogan in structured data, modest-fashion description; no domain, canonical route, sitemap, or robots-policy changes. Monogram favicon and dedicated maskable PWA asset. Do not claim trademark clearance.
## Editorial
Warm, concise Indonesian, practical style advice. No exaggerated claims, coercion, fabricated testimonials, or claims about piety. Keep affiliate disclosure visible and preserve existing publication safeguards. Do not change posting schedules or Meta credentials in a rebrand.
## Rollout
CI, build, public and Studio visual regression before production. This first PR covers core navigation, SEO, shared palette and PWA; full kit icon adoption across all secondary controls and automated editorial art/prompt rebranding require separate verified updates. 
