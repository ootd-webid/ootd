# Search indexing — 14 December 2026

User's Search Console screenshot, report updated 11 December: 34 indexed, 159 not indexed, six exclusion reasons (detail unavailable). These are historical discovered URLs, not necessarily 159 missing public pages. Do not index private Studio, saved views, filters, obsolete redirects or removed products simply to increase the count.

Live read-only public audit: root canonical and index,follow; catalog sitemap 53 URLs (40 products, 8 categories, 5 home/information pages), Journal sitemap 11 URLs (landing and 10 articles), total 64. Both sitemap endpoints and robots.txt reachable. Saved view intentionally noindex; nonexistent product returned 404. Search Console account report and its six reasons could not be retrieved from the connected browser. No indexing requests or verification changes made.

Changes: anonymous sitemap fallback includes the same visible category filter and public image/category projection as REST. Journal sitemap includes validated real article modification dates and deduplicates URLs. Old index.html and trailing-slash Journal paths permanently redirect without losing listening/tracking parameters. Server metadata replaces conflicting preview canonical/robots/description/social metadata, retains verification and other head tags. Missing information prerender returns temporary 503, not a blank indexable page. No public URL slug changes, no Studio or RLS access change, no artificial timestamp or forced indexing.

After CI, merge and deploy matching public Edge bundle and Cloudflare Worker. Confirm production XML, canonical/robots, valid public URLs, redirects and 404/503. In Search Console submit or review sitemap.xml and journal/sitemap.xml, filter the report by submitted sitemap and inspect affected valid URLs; request indexing selectively after confirming the live fix. Exclusion reasons require the detailed Pages report. Google controls indexing and reporting lag.

Storage PR342: cleanup workflow verified 17 removed, actual 692.43 MB. Legacy compression stage exists but promotion requires manual workflow and visual quality approval. No video replaced in this PR. No paid API calls.
