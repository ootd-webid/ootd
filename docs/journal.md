# OOTD Journal

Manual publishing foundation. Owner manages drafts, previews plain text paragraphs and `##` headings, selects up to five existing products, publishes or archives. Previously published slugs are immutable. Public Cloudflare routes `/journal`, `/journal/:slug`, `/journal/sitemap.xml` read only published rows using anon RLS. Public article HTML includes canonical, Article structured data, escaped text and current product cards. Product images are reused from catalog; no separate uploads or AI generation. Article list is paginated; Studio displays latest 200. Journal automation, dedicated images and analytics are separate future phases. No demo articles are seeded.

## Daily engine
One job per WIB date, at most two attempts, up to three calendar days prepared. AI uses catalog facts, recent articles and existing seasonal/trend context. Default disabled; draft generation and auto-publish separate settings. Auto publication requires unchanged draft revision and active related product, during the one-hour publication window. Validation is structural and heuristic, not independent fact-checking. No social distribution or article-specific analytics yet.
