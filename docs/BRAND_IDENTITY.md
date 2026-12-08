# OOTD Brand Identity & Design System 2.0

Approved direction: OOTD — Outfit of the Deen. Slogan: **Wear Your Values.**
Positioning: curated modest fashion and practical everyday inspiration, with transparent affiliate recommendations. Do not equate dress with a person's faith or moral worth.
Source: owner-supplied ootd-brand-kit.zip and brand sheet, December 2026. The stacked OO/TD monogram (OO above TD, gold dot inside the upper-right O) is the **primary logo**, confirmed by the owner on 8 December 2026. Preserve the exact geometry from logo/monogram-color.svg; only theme color, scale and safe padding may vary. The lowercase wordmark is secondary, for footer or optional editorial lockups only. Do not substitute generic fonts, redraw the logo, add ornaments, or restore the horizontal wordmark as the primary header.

## Visual tokens
Olive #2F4A3C, sand gold #C4A26B, cream #F7F5F0, ink #1D2421, terracotta #B7776B. Use olive on cream, cream on ink; gold is decorative or paired with dark ink, not small text on cream. Flat surfaces, no gratuitous gradients. Canonical tokens: app/styles/tokens.css. Geometry: lib/brand-mark.ts and app/icon*.svg. Core icons: lib/brand-icons.ts, components/brand-icon.tsx. Owner kit search, moon, home, journal; supplementary heart, camera, sun use the same 24px grid and 2px stroke.
## Interface
Compact stacked monogram with OUTFIT OF THE DEEN beside it, using one shared lockup and responsive dimensions across Storefront, Journal and Studio login. Studio dashboard, favicon, app icon, structured-data logo and OG default use the same primary monogram. Header/logo alignment and both theme variants must remain covered by regression tests. Use the secondary wordmark only in the footer. Navigation:, saved heart, theme toggle, book icon for Journal, home icon for catalog on Journal. Preserve accessible names, keyboard focus, 44px navigation targets, one visual-search action (camera/file chooser), search/filter events, mobile two-column product grid, existing routes and favorite storage. Slogan need not crowd the header. Keep product images accurate and full; do not add decorative crops.
## SEO
Full brand name, alternate OOTD, title OOTD Muslim & Muslimah | Outfit of the Deen, slogan in structured data, modest-fashion description; no domain, canonical route, sitemap, or robots-policy changes. Monogram favicon and dedicated maskable PWA asset. Do not claim trademark clearance.
## Editorial
Warm, concise Indonesian, practical style advice. No exaggerated claims, coercion, fabricated testimonials, or claims about piety. Keep affiliate disclosure visible and preserve existing publication safeguards. Do not change posting schedules or Meta credentials in a rebrand.
## Rollout
CI, build, public and Studio visual regression before production. The core rollout covers core navigation, SEO, shared palette and PWA; full kit icon adoption across all secondary controls and automated editorial art/prompt rebranding require separate verified updates. 
