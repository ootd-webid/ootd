# OOTD maintenance

- Read current callers, storage policies, and relevant tests before changing media flows.
- Keep browser upload, Studio relay, and Storage size and MIME contracts aligned. Shared browser/Worker limits live in lib/video-policy.ts.
- Preserve retry confirmation before retrying uploads whose response was lost.
- Run repository typecheck, relevant tests, and builds. Check CI on the final PR commit.
- Media workflow success and application build success are separate results. Report both when changing media processing.
- Diagnose the failing stage before changing conversion or validation rules. Preserve source archives on failure.
- Include failed-network, duplicate/retry, and legacy-file cases when changing uploads.
- The owner merges pull requests. Production archive conversion runs only from main through the existing authenticated workflow.

## Canonical product and design rules

- The canonical visual standards are recorded here so every contributor and AI mode follows the same product experience.
- Smartphone catalogues at viewport widths up to and including 620px always show exactly two product cards per row, in every catalogue mode and theme.
- Tablet catalogues retain their existing user choice of two, three, or four columns. Desktop layout and its existing responsive behavior remain unchanged unless requested.
- Storefront cards use square product photos; product detail photos preserve their original proportions without distortion. Keep original media files intact.
- Keep light and dark themes visually coherent. The established OOTD direction is modern, minimal, elegant, professional, compact, and informative, with concise navigation.
- Catalogue search exposes one camera icon for the native image picker (camera or existing photo when offered by the device); never force capture or add a separate gallery icon.
- Public storefront footer uses one horizontal row of five navigation links on smartphones through 620px, without wrapping or horizontal overflow; mobile labels are Journal, Tentang, Privasi, Syarat, Kontak. Preserve full accessible names and desktop labels. Use a single Kontak entry. Do not repeat an email action or address in the footer; keep the contact address on the Kontak page.
- Keep server-rendered and interactive catalogues consistent in breakpoints, grid count, image `sizes`, and image priority. Cover these contracts with regression tests.

- The approved master brand is OOTD (Outfit Of The Deen), with the Connected O symbol and exact tagline `Wear Your Values.`. Share the symbol across storefront, Journal, Studio, favicon and web app icons. See [BRAND_GUIDELINES.md](BRAND_GUIDELINES.md). Keep assets local and theme-compatible; never expose the private branding bucket.

## Design change control

- Treat this file and the existing storefront implementation as the canonical product and design contract across Chat, Work, and model changes.
- Do not change the established visual direction, responsive choices, or product behavior without an explicit user request.
- If a visual improvement is recommended, explain the user-facing benefit and scope, and wait for the user's approval before changing the canonical design.
- An explicit redesign request authorizes updating the relevant standards here alongside the implementation and regression coverage.

## Product discovery on phones

- Use bottom sheets up to 620px, one vertical scroll area, a reachable purchase bar, and direct access to video. Keep the full description accessible.
- Separate photo selection from comparison results. Show two cards at a time and allow a third by horizontal swipe. Never infer a photo-to-variant mapping from image order.
- Keep recent views in component memory only. Process reference photos locally.

## Responsive mockup alignment — 16 December 2026

- The approved 23-page Personal Fashion Discovery reference covers catalog, product detail, comparison selection, comparison result, Find My Match, Stylist and Outfit at 1440×900, 820×1100 and 390×844. Do not ship the PDF navigation frame or sample data.
- Keep the two-column phone grid and existing tablet column preference. Make discovery directly reachable without removing Filter, and retain the recommendation feature switch.
- Use a warm ivory surface, deep green accent, editorial serif headings and accessible sans-serif controls; the approved reference palette is #214538, #182E26, #F9F8F4, #FFFFFF, #E4ECE4, #596A63, #DADFD8 and #F1E7DB. Scope light palette changes to the public catalog; preserve dark theme and Studio branding. Do not claim complete token adoption until validated.
- Never ship native-looking rectangular browser buttons or underlined button labels on public discovery/detail controls. Desktop and tablet display compact text shortcuts; smartphones display only Find My Match alongside Pilihan hari ini in the same row, with Stylist and Outfit still available in the discovery panel and Filter. No extra navigation row. Read-more is a borderless text action with a chevron, 44px minimum touch target, clear expanded state and keyboard focus. Wide discovery screens use two-column editorial Stylist and Outfit layouts; narrow screens stack naturally.
- Desktop and tablet product galleries keep the main photo above horizontal thumbnails and direct Foto/Video controls. Product category is shown only from real catalog data; preserve contain sizing and the reachable purchase bar. The comparison picker always offers search and visibly marks selected products; its selection tray stays at the bottom, and comparison opens only through Lihat perbandingan.
- Comparison uses actual positive prices and recorded variants, never guessed benefits. Show a desktop summary only when there is space. Occasion imagery requires a catalog match; absent imagery falls back to text. Outfit collage uses actual selected products; keep editing, locks and saved sets. Reference uploads remain local.
- Release gate: visually compare all seven surfaces at all three reference sizes; test narrow phones 320–430, tablet 768–1024 and desktop 1280–1920 in both themes. Capture screenshots and verify interactions; do not declare 95% similarity or production deployment from green compile alone. No paid API, schema or publishing changes.

## Final refinement release gates

- Keep the established shortcut row, 2-column smartphone grid, tablet density setting, catalog search, existing dark theme, product sheet, and marketplace controls. No further visual redesign without an explicit request.
- Render the discovery title during initial catalog load and server rendering; only expose interactive controls when data is ready. Catalog color matches use exact recorded variant labels and only explicit unambiguous photo labels for photo-to-color association. Never infer from photo position or generic alt text. User-selected color overrides asynchronous detection.
- Prefer a viable top/bottom combination within budget; maintain lock, availability and audience constraints. Rank partial Stylist preference matches above unrelated alternatives without relaxing hard filters. Reuse bounded decoded photos; no new persistent private cache.
- Audit public data read-only, keep factual description text and remove editor residue at render time. No mass rewrite or schema changes without separately verified data. Preserve Journal, Studio, SEO, access and scheduled content. Require full CI and production revision check; screenshots are evidence, not a quantified visual similarity guarantee.

## OOTD Studio

- Use Studio's shared warm rose palette, theme tokens, labeled status indicators, and reusable controls across admin pages.
- Use a labeled sidebar above 1100px, a navigation rail from 701px through 1100px, and bottom navigation through 700px. Keep the same destinations and role gates across viewport sizes.
- Use a scannable product list with thumbnail, price and status. Align fields in the desktop list and keep controls reachable by touch on smaller screens.
- Studio redesigns must review Ringkasan, Produk and its editor, Konten (Journal, Sosial and Kalender), Lainnya, Kategori, Analitik, Pengaturan, account and sign-in surfaces together. Reuse shared controls and states. Keep urgent work visible and put history behind disclosure when it would crowd the current workflow.

- Centralize social credentials in Pengaturan → Integrasi: one shared Meta connection for Facebook/Instagram and a separate Threads connection on the same screen. Keep credentials out of content and publication scheduling; retain owner verification, masked inputs, and existing authenticated API actions.

- Social Connect OAuth architecture and security gates are defined in [docs/social-connect-oauth.md](docs/social-connect-oauth.md). Use provider consent instead of routine manual token entry; keep the existing manual fallback, fixed account identity checks, Vault, owner gate and publication safety. Do not activate OAuth until actual provider configuration and end-to-end consent are verified.

- The Integrasi screen uses one dedicated SocialIntegrations workspace with aligned Facebook, Instagram and Threads rows, shared Meta status, independent Threads status, a single advanced disclosure for manual credentials, and provider-specific check/reconnect actions. Do not mount publication/queue components in Integrasi. Show OAuth only when available; retain the owner gate and manual recovery.

- Keep SocialIntegrations compact: provider check/reconnect actions on group headings, no repeated connection-count subtitles, semantic green/warning/red status with light/dark contrast, and the advanced disclosure reachable without excessive desktop scrolling. A valid label means valid at last check, not proof of a live successful publication.
