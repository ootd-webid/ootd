# OOTD SEO rollout
- Phase 0: canonical public home and valid product pages return real HTML content for all visitors, using the existing anonymous 30-second catalog cache. React consumes the embedded initial catalog and revalidates. Temporary catalog failures return 503 with Retry-After rather than a false noindex; missing products return 404. Search/filter URLs remain noindex.
- Phase 1: initial HTML includes Organization, WebSite, Product, price/currency Offer and BreadcrumbList JSON-LD. Stock availability only asserted for explicitly sold-out records; selected third-party reviews are not used as aggregate ratings; no fictitious seller or brand.
- Phase 2: automatic metadata from existing product facts and automatic alt text fallback. Existing editorial title and content validation remains in place. Manual content quality review remains necessary for thin or duplicated affiliate descriptions.
- Phase 3: category links are crawlable navigation but category/filter pages stay noindex until dedicated landing pages with sufficient original content and accurate pagination are implemented.
- Phase 4: sitemap includes public stable thumbnail URLs when REST returns image data. Existing Edge fallback can still return slugs without images.
- Phase 5: product pages fetch a bounded list of same-category related items after the initial render, without loading the entire catalog.
- Phase 6: Search Console domain verification, sitemap submission, URL inspection and Rich Results Test require authorized access; no verification or indexing claimed. Submit https://ootd.web.id/sitemap.xml at https://search.google.com/search-console.
- Phase 7: tests cover HTML, JSON-LD escaping, canonical, noindex, 404/503, image sitemap, and factual metadata. Run CI/build/browser regression and live production verification before claiming deployment.

Google guidance: https://developers.google.com/search/docs/appearance/structured-data/product-snippet and https://developers.google.com/search/docs/crawling-indexing/javascript/javascript-seo-basics.
No changes to Studio, RLS, private storage, social automation or product URLs. Do not merge with failed CI.
