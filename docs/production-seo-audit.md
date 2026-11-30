# Production SEO audit
- Cloudflare, not Next.js, serves the production storefront. The static preview shell included noindex; the Worker now rewrites metadata only for the apex domain. Admin and preview remain excluded.
- Canonical URLs match existing query routes. Legacy product and legal paths redirect. Sitemap uses only public RLS-visible products. Filters and legacy outfits are noindex.
- Search Console: verify Domain property ootd.web.id via DNS, submit https://ootd.web.id/sitemap.xml, inspect the home and product URLs. Indexing is not guaranteed; rendered content still requires JavaScript. No credentials or DNS changes attempted.
- Category migration retains legacy rows hidden and moves their product references to Busana Muslim.
- Security follow-up: retain intentionally restricted RLS tables and currently used MFA RPCs. Review leaked password protection in Supabase Auth settings; unused indexes require observation before removal. Legacy Next.js routes remain for compatibility.
