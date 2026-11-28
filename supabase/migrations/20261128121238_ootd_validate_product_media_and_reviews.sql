create function public.valid_market_reviews(value jsonb) returns boolean language sql immutable set search_path='' as $$
 select case when jsonb_typeof(value)='array' then not exists(
 select from jsonb_array_elements(value) r where jsonb_typeof(r) is distinct from 'object' or
 coalesce(r->>'source','') not in ('shopee','tokopedia','tiktok_shop') or
 jsonb_typeof(r->'stars') is distinct from 'number' or coalesce(r->>'stars','') !~ '^[1-5]$' or
 jsonb_typeof(r->'text') is distinct from 'string' or length(trim(coalesce(r->>'text',''))) not between 1 and 1500
 ) else false end
$$;
alter table public.products add constraint products_market_reviews_valid check(public.valid_market_reviews(reviews)),
 add constraint products_video_path_valid check(video_path is null or video_path ~ ('^'||id::text||'/[0-9a-f-]{36}[.](mp4|webm)$'));
