-- Additive marketplace destinations. The existing primary URL remains the automation contract.
alter type public.marketplace add value if not exists 'lazada';
alter table public.products add column if not exists marketplace_links jsonb not null default '{}'::jsonb;
alter table public.products add constraint products_marketplace_links_valid check (
 jsonb_typeof(marketplace_links)='object'
 and marketplace_links - array['shopee','tokopedia','tiktok_shop','lazada'] = '{}'::jsonb
 and (not marketplace_links ? 'shopee' or (jsonb_typeof(marketplace_links->'shopee')='string' and length(marketplace_links->>'shopee')<=4096 and marketplace_links->>'shopee' ~ '^https://(shopee[.]co[.]id|s[.]shopee[.]co[.]id|shope[.]ee)/[^[:space:]]+$'))
 and (not marketplace_links ? 'tokopedia' or (jsonb_typeof(marketplace_links->'tokopedia')='string' and length(marketplace_links->>'tokopedia')<=4096 and marketplace_links->>'tokopedia' ~ '^https://(tokopedia[.]com|www[.]tokopedia[.]com|tk[.]tokopedia[.]com|tokopedia[.]link)/[^[:space:]]+$'))
 and (not marketplace_links ? 'tiktok_shop' or (jsonb_typeof(marketplace_links->'tiktok_shop')='string' and length(marketplace_links->>'tiktok_shop')<=4096 and marketplace_links->>'tiktok_shop' ~ '^https://(shop[.]tiktok[.]com|vt[.]tiktok[.]com|vm[.]tiktok[.]com|www[.]tiktok[.]com)/[^[:space:]]+$'))
 and (not marketplace_links ? 'lazada' or (jsonb_typeof(marketplace_links->'lazada')='string' and length(marketplace_links->>'lazada')<=4096 and marketplace_links->>'lazada' ~ '^https://(lazada[.]co[.]id|www[.]lazada[.]co[.]id|s[.]lazada[.]co[.]id|lzd[.]co)/[^[:space:]]+$'))
 );
alter table public.products add column if not exists additional_marketplaces text[] generated always as (
 array_remove(array[
 case when marketplace_links ? 'shopee' then 'shopee' end,
 case when marketplace_links ? 'tokopedia' then 'tokopedia' end,
 case when marketplace_links ? 'tiktok_shop' then 'tiktok_shop' end,
 case when marketplace_links ? 'lazada' then 'lazada' end
 ],null::text)) stored;
-- Existing products and their RLS remain unchanged.
