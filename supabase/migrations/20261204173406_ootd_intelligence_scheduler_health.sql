CREATE OR REPLACE FUNCTION ootd_private.intelligence_snapshot()
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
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
  'ai',(select jsonb_build_object('day',day,'gemini_calls',daily_count,'blocked_until',blocked_until) from public.ootd_ai_global_budget where id),
  'jobs',coalesce((select jsonb_agg(jsonb_build_object('name',j.jobname,'active',j.active,'last_status',r.status,'last_run',r.start_time) order by j.jobname) from cron.job j left join lateral (select d.status,d.start_time from cron.job_run_details d where d.jobid=j.jobid order by d.start_time desc limit 1) r on true where j.jobname like 'ootd-%'),'[]'::jsonb),
  'cover',(select jsonb_build_object('failed_7d',count(*) filter(where state='failed' and updated_at>=now()-interval '7 days'),'published_7d',count(*) filter(where state='published' and updated_at>=now()-interval '7 days')) from public.ootd_cover_jobs),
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
$function$
;
