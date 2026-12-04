
-- Anonymous, daily aggregate counters. The all-zero UUID denotes the storefront, not a product.
create table public.ootd_traffic_daily(
 day date not null,
 product_id uuid not null,
 source text not null check(source in ('direct','facebook','instagram','threads','pinterest','whatsapp','google','other')),
 views bigint not null default 0 check(views>=0),
 purchase_clicks bigint not null default 0 check(purchase_clicks>=0),
 primary key(day,product_id,source)
);
create table public.ootd_traffic_budget(
 id boolean primary key default true check(id),
 minute_at timestamptz not null default date_trunc('minute',now()),
 minute_count integer not null default 0,
 day date not null default (now() at time zone 'Asia/Jakarta')::date,
 day_count integer not null default 0
);
insert into public.ootd_traffic_budget(id) values(true);
alter table public.ootd_traffic_daily enable row level security;
alter table public.ootd_traffic_budget enable row level security;
revoke all on public.ootd_traffic_daily,public.ootd_traffic_budget from public,anon,authenticated,service_role;
-- Only the existing public Edge handler may invoke this narrow mutation. Global write caps
-- protect storage/cost; the counters are approximate events, not unique people or sales.
create function public.ootd_record_traffic(kind text,slug text,channel text) returns boolean
language plpgsql security definer set search_path='' as $$
declare target uuid:='00000000-0000-0000-0000-000000000000'; d date:=(now() at time zone 'Asia/Jakarta')::date; m timestamptz:=date_trunc('minute',now()); b public.ootd_traffic_budget%rowtype;
begin
 if kind is null or kind not in ('view','click') or channel is null or channel not in ('direct','facebook','instagram','threads','pinterest','whatsapp','google','other') then return false;end if;
 if slug is null then
  if kind<>'view' then return false;end if;
 else
  if slug!~'^[a-z0-9][a-z0-9-]{0,240}$' then return false;end if;
  select p.id into target from public.products p where p.slug=slug and p.deleted_at is null and p.status in ('active','soldout') and (kind='view' or p.status='active') limit 1;
  if not found then return false;end if;
 end if;
 select * into b from public.ootd_traffic_budget where id for update;
 if not found then return false;end if;
 if (b.minute_at=m and b.minute_count>=300) or (b.day=d and b.day_count>=50000) then return false;end if;
 update public.ootd_traffic_budget set minute_at=m,minute_count=case when b.minute_at=m then b.minute_count+1 else 1 end,day=d,day_count=case when b.day=d then b.day_count+1 else 1 end where id;
 insert into public.ootd_traffic_daily(day,product_id,source,views,purchase_clicks)
 values(d,target,channel,case when kind='view' then 1 else 0 end,case when kind='click' then 1 else 0 end)
 on conflict(day,product_id,source) do update set views=ootd_traffic_daily.views+excluded.views,purchase_clicks=ootd_traffic_daily.purchase_clicks+excluded.purchase_clicks;
 return true;
end $$;
revoke all on function public.ootd_record_traffic(text,text,text) from public,anon,authenticated;
grant execute on function public.ootd_record_traffic(text,text,text) to service_role;
-- Retain aggregates for one year. No raw event, IP, user agent or visitor identifier is stored.
create function ootd_private.traffic_retention() returns void language sql security invoker set search_path='' as $$
 delete from public.ootd_traffic_daily where day < (now() at time zone 'Asia/Jakarta')::date-365
$$;
revoke all on function ootd_private.traffic_retention() from public,anon,authenticated,service_role;
select cron.schedule('ootd-traffic-retention','25 2 * * *','select ootd_private.traffic_retention()');
create function ootd_private.intelligence_snapshot() returns jsonb language sql stable security invoker set search_path='' as $$
 with bounds as (select now() as t,now()+interval '72 hours' as until,(now() at time zone 'Asia/Jakarta')::date as d),
 cfg as (select * from public.ootd_social_settings where id),
 schedule_times as (
  select distinct dates.day::date+times.tm::time as local_slot
  from cfg c cross join bounds b
  cross join lateral generate_series(date_trunc('day',b.t at time zone 'Asia/Jakarta'),date_trunc('day',b.until at time zone 'Asia/Jakarta'),interval '1 day') dates(day)
  cross join lateral (
   select unnest(c.times) as tm where c.calendar is null and extract(isodow from dates.day)::integer=any(c.days)
   union
   select v->>'time' from jsonb_array_elements(coalesce(c.calendar->'dates'->to_char(dates.day,'YYYY-MM-DD'),c.calendar->'weekly'->extract(isodow from dates.day)::text,'[]'::jsonb)) v where c.calendar is not null
  ) times
  where times.tm~'^([01][0-9]|2[0-3]):[0-5][0-9]$'
  and (dates.day::date+times.tm::time) at time zone 'Asia/Jakarta'>=b.t and (dates.day::date+times.tm::time) at time zone 'Asia/Jakarta'<b.until
 ),
 expected as (
  select s.local_slot at time zone 'Asia/Jakarta' as slot,r->>'channel' as channel,r->>'kind' as kind
  from cfg c cross join schedule_times s cross join lateral ootd_private.social_calendar_slots(c,s.local_slot) r
 ),
 upcoming as (
  select q.*,case
   when q.content_kind='text' then cardinality(q.media_paths)=0 and length(btrim(q.caption))>0
   when cardinality(q.media_paths)=0 then false
   else not exists (
    select 1 from unnest(q.media_paths) x(path)
    left join public.product_images i on i.product_id=q.product_id and i.url=x.path
    cross join lateral (select public.ootd_cover_social_media(q.product_id,q.content_kind) as paths) v
    where public.ootd_social_media_resolve(case when q.content_kind='reels' then 'product-videos' else 'fashion-images' end,
     case when q.content_kind='photo' and coalesce(i.alt,'') like 'Visual AI:%' and cardinality(v.paths)=1 then v.paths[1] else x.path end,
     case when q.content_kind='reels' then 'reels' else 'feed' end) is null
   ) and length(btrim(q.caption))>0 end as media_ready
  from public.ootd_social_queue q cross join bounds b
  left join public.ootd_social_publications p on p.queue_id=q.id
  where not q.editorial and q.state='draft' and q.archived_at is null and q.slot>=b.t and q.slot<b.until
  and (p.state is null or p.state in ('queued','preparing','retry','sending','submitted'))
  and exists(select 1 from public.products pr where pr.id=q.product_id and pr.deleted_at is null and pr.status='active' and pr.affiliate_url=q.affiliate_url)
 ),
 traffic as (select a.* from public.ootd_traffic_daily a cross join bounds b where a.day between b.d-29 and b.d),
 top_products as (
  select p.id,p.name,coalesce(sum(t.views),0)::bigint as views,coalesce(sum(t.purchase_clicks),0)::bigint as clicks
  from traffic t join public.products p on p.id=t.product_id where p.deleted_at is null group by p.id,p.name order by clicks desc,views desc,p.id limit 10
 ),
 sources as (select source,sum(views)::bigint as views,sum(purchase_clicks)::bigint as clicks from traffic group by source order by clicks desc,views desc,source),
 daily as (select day,sum(views)::bigint as views,sum(purchase_clicks)::bigint as clicks from traffic group by day order by day),
 storage_usage as (select bucket_id as bucket,count(*) as files,coalesce(sum(case when metadata->>'size'~'^[0-9]+$' then (metadata->>'size')::bigint else 0 end),0)::bigint as bytes from storage.objects group by bucket_id),
 publication_counts as (select platform,state,count(*) as total from public.ootd_social_publications cross join bounds b where slot>=b.t-interval '7 days' group by 1,2),
 recent_errors as (
  select channel,code,slot from (
   select platform as channel,error_code as code,slot from public.ootd_social_publications where state in ('failed','uncertain') and error_code is not null
   union all select 'Facebook branding',error_code,slot from public.ootd_facebook_editorial_jobs where state='failed' and error_code is not null
   union all select 'Threads',error_code,slot from public.ootd_threads_queue where state in ('failed','uncertain') and error_code is not null
  ) errs cross join bounds b where slot>=b.t-interval '7 days' order by slot desc limit 12
 )
 select jsonb_build_object(
  'as_of',(select t from bounds),
  'horizon_hours',72,
  'meta',jsonb_build_object(
   'enabled',(select enabled from cfg),'publisher_enabled',(select enabled_since is not null from public.ootd_social_publish_control where id),
   'cooldown',coalesce((select (calendar->>'cooldown')::int from cfg),1),
   'expected',(select count(*) from expected),
   'prepared',(select count(*) from upcoming),
   'media_ready',(select count(*) from upcoming where media_ready),
   'unfilled',(select count(*) from expected e where not exists(select 1 from upcoming q where q.slot=e.slot and split_part(q.platform,'_',1)=e.channel and (e.kind='auto' or e.kind=q.content_kind))),
   'connection',(select jsonb_build_object('state',state,'checked_at',checked_at,'expires_at',expires_at,'data_expires_at',data_expires_at) from public.ootd_social_connection where id)),
  'editorial',(select jsonb_build_object('enabled',e.enabled,'ready',count(j.slot) filter(where j.state='ready'),'generating',count(j.slot) filter(where j.state='generating'),'failed',count(j.slot) filter(where j.state='failed')) from public.ootd_facebook_editorial_settings e cross join bounds b left join public.ootd_facebook_editorial_jobs j on j.slot>=b.t and j.slot<b.until where e.id group by e.enabled),
  'threads',jsonb_build_object('connection',(select jsonb_build_object('state',state,'enabled',enabled,'expires_at',expires_at,'checked_at',checked_at) from public.ootd_threads_connection where id),'queued',(select count(*) from public.ootd_threads_queue cross join bounds b where slot>=b.t and slot<b.until and state='queued'),'published_7d',(select count(*) from public.ootd_threads_queue cross join bounds b where state='published' and slot>=b.t-interval '7 days'),'measured_24h',(select count(*) from public.ootd_threads_insights where day_one is not null)),
  'publication_7d',coalesce((select jsonb_agg(to_jsonb(x) order by x.platform,x.state) from publication_counts x),'[]'::jsonb),
  'errors',coalesce((select jsonb_agg(to_jsonb(x) order by x.slot desc) from recent_errors x),'[]'::jsonb),
  'storage',coalesce((select jsonb_agg(to_jsonb(x) order by x.bytes desc) from storage_usage x),'[]'::jsonb),
  'drive',(select jsonb_build_object('total',count(*),'synced',count(*) filter(where revision=synced_revision),'errors',count(*) filter(where last_error is not null)) from public.ootd_drive_queue),
  'market',jsonb_build_object('active_products',(select count(*) from public.products where status='active' and deleted_at is null),'unavailable_checks',(select count(*) from public.ootd_market_recommendations where state='unavailable'),'last_check',(select max(checked_at) from public.ootd_market_recommendations)),
  'traffic',jsonb_build_object('days',30,'views',coalesce((select sum(views) from traffic),0),'clicks',coalesce((select sum(purchase_clicks) from traffic),0),'product_views',coalesce((select sum(views) from traffic where product_id<>'00000000-0000-0000-0000-000000000000'),0),'first_day',(select min(day) from traffic),'products',coalesce((select jsonb_agg(to_jsonb(x) order by x.clicks desc,x.views desc,x.id) from top_products x),'[]'::jsonb),'sources',coalesce((select jsonb_agg(to_jsonb(x) order by x.clicks desc,x.views desc,x.source) from sources x),'[]'::jsonb),'daily',coalesce((select jsonb_agg(to_jsonb(x) order by x.day) from daily x),'[]'::jsonb))
 )
$$;
revoke all on function ootd_private.intelligence_snapshot() from public,anon,authenticated,service_role;
-- Owner session (including current membership and configured MFA) is checked before any data is read.
create function public.ootd_intelligence_report() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or public.ootd_team_owner() is distinct from true then raise exception 'owner_required' using errcode='42501';end if;
 return ootd_private.intelligence_snapshot();
end $$;
revoke all on function public.ootd_intelligence_report() from public,anon,authenticated,service_role;
grant execute on function public.ootd_intelligence_report() to authenticated;

