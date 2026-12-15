-- Preserve the original report contract and add format-matched robust statistics.
create or replace function public.ootd_threads_insights_groups() returns jsonb language sql stable security invoker set search_path='' as $groups$
 with observed as (
  select q.style,q.topic,q.content_kind,to_char(q.slot at time zone 'Asia/Jakarta','HH24:MI') as hour,
   (i.day_one->>'views')::numeric as views,
   (i.day_one->>'likes')::numeric+(i.day_one->>'replies')::numeric+(i.day_one->>'reposts')::numeric+(i.day_one->>'quotes')::numeric as interactions
  from public.ootd_threads_insights i join public.ootd_threads_queue q on q.id=i.queue_id and q.remote_id=i.remote_id
  where q.state='published' and q.source='auto' and i.day_one_at>now()-interval '30 days'
    and i.day_one_at<=now() and i.day_one is not null
    and not exists(select 1 from unnest(array['views','likes','replies','reposts','quotes']) k
      where case when jsonb_typeof(i.day_one->k)='number' then (i.day_one->>k)::numeric<0 else true end)
 ), expanded as (
  select v.dimension,v.label,o.views,o.interactions from observed o cross join lateral
   (values('style',o.style),('hour',o.hour),('topic',o.topic),('style_format',o.style||':'||o.content_kind)) v(dimension,label)
 ), grouped as (
  select dimension,label,count(*) as samples,round(avg(views),1) as avg_views,round(avg(interactions),1) as avg_interactions,
   round((percentile_cont(0.5) within group(order by views))::numeric,1) as median_views,
   round((percentile_cont(0.5) within group(order by interactions))::numeric,1) as median_interactions,
   max(views) as max_views,
   case when sum(views)>0 then round(sum(interactions)*100/sum(views),2) else null end as interactions_per_100_views
  from expanded group by dimension,label
 )
 select coalesce(jsonb_agg(to_jsonb(g) order by dimension,samples desc,label),'[]'::jsonb) from grouped g
$groups$;
