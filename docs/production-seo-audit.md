# Production SEO audit
- Cloudflare, not Next.js, serves the production storefront. The static preview shell included noindex; the Worker now rewrites metadata only for the apex domain. Admin and preview remain excluded.
- Canonical URLs match existing query routes. Legacy product and legal paths redirect. Sitemap uses only public RLS-visible products. Filters and legacy outfits are noindex.
- Search Console: verify Domain property ootd.web.id via DNS, submit https://ootd.web.id/sitemap.xml, inspect the home and product URLs. Indexing is not guaranteed; rendered content still requires JavaScript. No credentials or DNS changes attempted.
- Category migration retains legacy rows hidden and moves their product references to Busana Muslim.
- Security follow-up: retain intentionally restricted RLS tables and currently used MFA RPCs. Review leaked password protection in Supabase Auth settings; unused indexes require observation before removal. Legacy Next.js routes remain for compatibility.

## Sitemap incident
Production returned 503 while SQL under role anon returned both public slugs and no matching sitemap REST request appeared in gateway logs. The Worker now calls native fetch via its global receiver using a URL string, retries transient failures once, logs only error classes/status, caches successful XML for 60 seconds, and tests the live Supabase catalog in CI. No database privileges or RLS policies changed. Confirm the production URL independently after deployment.

The first Worker fetch patch passed CI but production sitemap still returned 503. A second live path now uses the public Edge Function with the anonymous Supabase client. Build-time public sitemap snapshot is available as a last-known fallback for at most 24 hours, marked by X-OOTD-Sitemap-Source; no stale private data is queried. Exact original transport failure has not been proven. Production verification remains required.

## Worker runtime compatibility
The Worker compatibility date is 2026-11-27. Cloudflare's November 28 changelog documents that redirect:error needs the fetch_redirect_error flag until compatibility date 2026-12-22. SEO and thumbnail requests now use redirect:manual and reject all non-2xx responses without following redirects. Tests exercise the redirect rejection. This explains a likely runtime-only failure that Node CI previously missed; confirm actual production metadata and thumbnails after deployment.

## Product snippets and crawl coverage

OOTD is an affiliate catalogue. Publish the visible price as a Product Snippet offer when available. An OOTD product detail URL identifies the product page, not a checkout, and is not added as the offer URL. Stock status is included only when explicitly known. Do not infer active marketplace stock from the catalogue flag or add unverified reviews, ratings, identifiers, shipping, or returns. Google may still display noncritical recommendations for fields that are unavailable.

The catalog sitemap includes nonempty visible categories and public products. Journal has its own sitemap. Information pages are prerendered at build time so their main copy is readable before JavaScript. Search queries, saved-products views, Studio, and preview are excluded from indexing. After releasing, use Search Console to review representative URLs and the sitemap reports. Google controls actual indexing and rich-result appearance.
