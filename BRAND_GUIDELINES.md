# OOTD brand identity

- Master brand: OOTD (Outfit of the Day), fashion discovery and daily style inspiration, not a direct seller.
- Approved tagline: **Discover Your Everyday Style.**
- Philosophy: Discover, Express, Confidence.
- Connected O: linked forms represent fashion and individual identity. Source geometry is a vector reconstruction of the approved raster design. 
- Brand colors: Carbon Black #181818, Warm Ivory #F7F5F0, Soft Taupe #B4A79A, Muted Rose #B78482, Stone Grey #77736F. Existing storefront and Studio theme tokens remain in place; no wholesale recoloring.
- Canonical assets: lib/brand-mark.ts, app/icon.svg, app/brand-logo.svg, app/brand-social.svg. Build generates PNG and ICO icons, app manifest and social sharing images. Keep the path geometry aligned across assets; use currentColor in the inline logo for light/dark legibility.
- Supabase ootd-branding is a private archive, never a direct public dependency. No change to Storage policies.
- Keep storefront two products per row on phones, current search/navigation controls, one-row mobile footer and layout rules in AGENTS.md.
- Use the brand tagline and descriptive Indonesian SEO copy; preserve product-specific titles, descriptions, canonical URLs and product images. Journal and Studio share the master mark; Studio stays noindex.

- Search favicon: keep `/favicon-96.png` stable, square, publicly crawlable and declared first as PNG on the homepage. Preserve existing ICO, SVG, 48px and touch icon URLs. Verify actual deployment and request reindexing when changing identity; Google controls its search-result display.
