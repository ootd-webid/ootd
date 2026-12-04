-- Read-only Analytics report. Raw counters remain inaccessible to browser roles.
create function ootd_private.analytics_snapshot(start_on date,end_on date,selected_source text)
returns jsonb language sql stable security invoker set search_path='' as $body$
 with bounds as (select $1 as first,$2 as last,($2-$1+1) as days),
 traffic as materialized (
  select t.* from public.ootd_traffic_daily t cross join bounds b
  where t.day between b.first-b.days and b.last and ($3 is null or t.source=$3)
 ),
 current_rows as (select t.* from traffic t cross join bounds b where t.day>=b.first),
 previous_rows as (select t.* from traffic t cross join bounds b where t.day<b.first),
 current_totals as (select coalesce(sum(views),0) as views,coalesce(sum(views) filter(where product_id='00000000-0000-0000-0000-000000000000'),0) as catalog_views,coalesce(sum(views) filter(where product_id<>'00000000-0000-0000-0000-000000000000'),0) as product_views,coalesce(sum(purchase_clicks),0) as clicks from current_rows),
 previous_totals as (select coalesce(sum(views),0) as views,coalesce(sum(views) filter(where product_id='00000000-0000-0000-0000-000000000000'),0) as catalog_views,coalesce(sum(views) filter(where product_id<>'00000000-0000-0000-0000-000000000000'),0) as product_views,coalesce(sum(purchase_clicks),0) as clicks from previous_rows),
 dates as (select b.first+n as day from bounds b cross join lateral generate_series(0,b.days-1) g(n)),
 daily as (select d.day,coalesce(sum(t.views),0) as views,coalesce(sum(t.views) filter(where t.product_id='00000000-0000-0000-0000-000000000000'),0) as catalog_views,coalesce(sum(t.views) filter(where t.product_id<>'00000000-0000-0000-0000-000000000000'),0) as product_views,coalesce(sum(t.purchase_clicks),0) as clicks from dates d left join current_rows t on t.day=d.day group by d.day),
 sources as (select source,sum(views) as views,coalesce(sum(views) filter(where product_id='00000000-0000-0000-0000-000000000000'),0) as catalog_views,coalesce(sum(views) filter(where product_id<>'00000000-0000-0000-0000-000000000000'),0) as product_views,sum(purchase_clicks) as clicks from current_rows group by source having sum(views)+sum(purchase_clicks)>0),
 product_totals as (select product_id as id,sum(views) as views,sum(purchase_clicks) as clicks from current_rows where product_id<>'00000000-0000-0000-0000-000000000000' group by product_id having sum(views)+sum(purchase_clicks)>0),
 product_rows as (select t.id,coalesce(p.name,'Produk tidak tersedia') as name,p.slug,coalesce(c.name,'Tanpa kategori') as category,coalesce(p.marketplace::text,'unknown') as marketplace,case when p.id is null then 'unavailable' when p.deleted_at is not null then 'deleted' else p.status::text end as status,t.views,t.clicks from product_totals t left join public.products p on p.id=t.id left join public.categories c on c.id=p.category_id),
 categories as (select category as name,sum(views) as views,sum(clicks) as clicks from product_rows group by category),
 marketplaces as (select marketplace as name,sum(views) as views,sum(clicks) as clicks from product_rows group by marketplace),
 top_products as (select * from product_rows order by clicks desc,views desc,id limit 1000)
 select jsonb_build_object(
  'as_of',now(),'timezone','Asia/Jakarta','start_on',$1,'end_on',$2,
  'previous_start',(select first-days from bounds),'previous_end',$1-1,'source',$3,
  'available_since',(select min(day) from public.ootd_traffic_daily where ($3 is null or source=$3) and views+purchase_clicks>0),
  'last_recorded_day',(select max(day) from public.ootd_traffic_daily where ($3 is null or source=$3) and views+purchase_clicks>0),
  'totals',(select to_jsonb(t) from current_totals t),'previous',(select to_jsonb(t) from previous_totals t),
  'daily',coalesce((select jsonb_agg(to_jsonb(t) order by day) from daily t),'[]'::jsonb),
  'sources',coalesce((select jsonb_agg(to_jsonb(t) order by views desc,clicks desc,source) from sources t),'[]'::jsonb),
  'products',coalesce((select jsonb_agg(to_jsonb(t) order by clicks desc,views desc,id) from top_products t),'[]'::jsonb),
  'product_count',(select count(*) from product_totals),
  'categories',coalesce((select jsonb_agg(to_jsonb(t) order by clicks desc,views desc,name) from categories t),'[]'::jsonb),
  'marketplaces',coalesce((select jsonb_agg(to_jsonb(t) order by clicks desc,views desc,name) from marketplaces t),'[]'::jsonb)
 );
$body$;
revoke all on function ootd_private.analytics_snapshot(date,date,text) from public,anon,authenticated,service_role;

create function public.ootd_analytics_report(start_on date,end_on date,selected_source text default null)
returns jsonb language plpgsql stable security definer set search_path='' as $body$
begin
 if auth.uid() is null or public.ootd_team_owner() is distinct from true then raise exception 'owner_required' using errcode='42501';end if;
 if start_on is null or end_on is null or start_on>end_on or end_on-start_on>89 or start_on<(now() at time zone 'Asia/Jakarta')::date-365 or end_on>(now() at time zone 'Asia/Jakarta')::date then raise exception 'invalid_range' using errcode='22023';end if;
 if selected_source is not null and selected_source not in ('direct','facebook','instagram','threads','pinterest','whatsapp','google','other') then raise exception 'invalid_source' using errcode='22023';end if;
 return ootd_private.analytics_snapshot(start_on,end_on,selected_source);
end;
$body$;
revoke all on function public.ootd_analytics_report(date,date,text) from public,anon,authenticated,service_role;
grant execute on function public.ootd_analytics_report(date,date,text) to authenticated;
comment on function public.ootd_analytics_report(date,date,text) is 'Owner-only, read-only aggregate Analytics. Validates live membership/session using ootd_team_owner; no unique visitor identifiers or GA4 credentials.';
