-- Extend the existing Owner report; no new collector, provider request, public table, or schedule.
CREATE FUNCTION ootd_private.social_analytics_rollup(start_on date,end_on date)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $body$
 WITH bounds AS (
 SELECT start_on::timestamp AT TIME ZONE 'Asia/Jakarta' lo,(end_on+1)::timestamp AT TIME ZONE 'Asia/Jakarta' hi
 ), channels AS (SELECT unnest(ARRAY['facebook','instagram','threads']) AS channel),
 days AS (SELECT start_on+g AS day FROM generate_series(0,end_on-start_on) g),
 receipts AS (
 SELECT split_part(p.platform,'_',1) channel,p.state,p.slot
 FROM public.ootd_social_publications p CROSS JOIN bounds b
 WHERE p.slot>=b.lo AND p.slot<b.hi AND p.slot<=now() AND p.platform LIKE ANY(ARRAY['facebook_%','instagram_%'])
 UNION ALL
 SELECT 'threads',q.state,q.slot FROM public.ootd_threads_queue q CROSS JOIN bounds b
 WHERE q.slot>=b.lo AND q.slot<b.hi AND q.slot<=now()
 ), native_posts AS (
 SELECT split_part(p.platform,'_',1) channel,p.queue_id,p.published_at,s.observed_at,s.day_one_at,
 jsonb_build_object('reactions',s.reactions,'comments',s.comments) metrics
 FROM public.ootd_social_publications p CROSS JOIN bounds b
 LEFT JOIN public.ootd_meta_engagement_samples s ON s.queue_id=p.queue_id AND s.remote_id=p.remote_id
 WHERE p.state='published' AND p.remote_id~'^[0-9_]{1,100}$' AND p.published_at IS NOT NULL AND p.slot>=b.lo AND p.slot<b.hi AND p.slot<=now() AND p.platform LIKE ANY(ARRAY['facebook_%','instagram_%'])
 UNION ALL
 SELECT 'threads',q.id,q.slot,s.observed_at,s.day_one_at,coalesce(s.metrics,'{}'::jsonb)
 FROM public.ootd_threads_queue q CROSS JOIN bounds b
 LEFT JOIN public.ootd_threads_insights s ON s.queue_id=q.id AND s.remote_id=q.remote_id
 WHERE q.state='published' AND q.remote_id~'^[0-9_]{1,100}$' AND q.slot>=b.lo AND q.slot<b.hi AND q.slot<=now()
 ), metric_keys AS (
 SELECT c.channel,unnest(CASE WHEN c.channel='threads' THEN ARRAY['views','likes','replies','reposts','quotes','shares'] ELSE ARRAY['reactions','comments'] END) metric FROM channels c
 ), values_by_post AS (
 SELECT p.channel,p.queue_id,k.metric,
 CASE WHEN p.observed_at IS NOT NULL AND jsonb_typeof(p.metrics->k.metric)='number' THEN
 CASE WHEN (p.metrics->>k.metric)::numeric>=0 THEN (p.metrics->>k.metric)::numeric END END AS value
 FROM native_posts p JOIN metric_keys k ON k.channel=p.channel
 ), metric_totals AS (
 SELECT k.channel,k.metric,count(v.value) covered,sum(v.value) total FROM metric_keys k LEFT JOIN values_by_post v ON v.channel=k.channel AND v.metric=k.metric GROUP BY k.channel,k.metric
 ), observed_posts AS (
 SELECT channel,queue_id,count(value) measured FROM values_by_post GROUP BY channel,queue_id
 ), coverage AS (
 SELECT c.channel,count(p.queue_id) eligible,count(p.queue_id) FILTER(WHERE o.measured>0) observed,
 count(p.queue_id) FILTER(WHERE p.day_one_at IS NOT NULL) comparable,
 max(p.observed_at) FILTER(WHERE o.measured>0) last_observed
 FROM channels c LEFT JOIN native_posts p ON p.channel=c.channel LEFT JOIN observed_posts o ON o.channel=p.channel AND o.queue_id=p.queue_id GROUP BY c.channel
 ), delivery_daily AS (
 SELECT channel,(slot AT TIME ZONE 'Asia/Jakarta')::date AS day,count(*) FILTER(WHERE state='published') published,count(*) FILTER(WHERE state='failed') failed,count(*) FILTER(WHERE state='uncertain') uncertain FROM receipts GROUP BY 1,2
 ), traffic_daily AS (
 SELECT source channel,day,sum(views) views,sum(purchase_clicks) clicks FROM public.ootd_traffic_daily WHERE source IN ('facebook','instagram','threads') AND day BETWEEN start_on AND end_on GROUP BY 1,2
 ), daily AS (
 SELECT c.channel,d.day,coalesce(p.published,0) published,coalesce(p.failed,0) failed,coalesce(p.uncertain,0) uncertain,coalesce(t.views,0) views,coalesce(t.clicks,0) clicks
 FROM channels c CROSS JOIN days d LEFT JOIN delivery_daily p ON p.channel=c.channel AND p.day=d.day LEFT JOIN traffic_daily t ON t.channel=c.channel AND t.day=d.day
 )
 SELECT jsonb_build_object(
 'native',(SELECT jsonb_agg(to_jsonb(c)||jsonb_build_object('metrics',(SELECT jsonb_agg(jsonb_build_object('key',m.metric,'covered',m.covered,'total',m.total) ORDER BY m.metric) FROM metric_totals m WHERE m.channel=c.channel)) ORDER BY c.channel) FROM coverage c),
 'daily',coalesce((SELECT jsonb_agg(to_jsonb(d) ORDER BY day,channel) FROM daily d),'[]'::jsonb),
 'sync',jsonb_build_object('meta',(SELECT jsonb_build_object('state',state,'checked_at',finished_at) FROM public.ootd_meta_engagement_control WHERE id),'threads',(SELECT jsonb_build_object('state',state,'checked_at',checked_at) FROM public.ootd_threads_insights_control WHERE id))
 );
$body$;
REVOKE ALL ON FUNCTION ootd_private.social_analytics_rollup(date,date) FROM PUBLIC,anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION ootd_private.social_intelligence_snapshot(start_on date,end_on date)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $body$
 WITH bounds AS (SELECT start_on::timestamp AT TIME ZONE 'Asia/Jakarta' AS lo,(end_on+1)::timestamp AT TIME ZONE 'Asia/Jakarta' AS hi),
 receipts AS (
 SELECT CASE WHEN p.platform LIKE 'facebook_%' THEN 'facebook' ELSE 'instagram' END AS platform,p.state,p.slot,coalesce(q.content_kind,'unknown') AS kind
 FROM public.ootd_social_publications p LEFT JOIN public.ootd_social_queue q ON q.id=p.queue_id CROSS JOIN bounds b
 WHERE p.slot>=b.lo AND p.slot<b.hi AND p.slot<=now()
 UNION ALL
 SELECT 'threads',q.state,q.slot,q.content_kind FROM public.ootd_threads_queue q CROSS JOIN bounds b WHERE q.slot>=b.lo AND q.slot<b.hi AND q.slot<=now()
 ), platforms AS (SELECT unnest(ARRAY['facebook','instagram','threads']) AS platform),
 delivery AS (SELECT p.platform,count(r.slot) FILTER(WHERE r.state='published') AS published,count(r.slot) FILTER(WHERE r.state='failed') AS failed,count(r.slot) FILTER(WHERE r.state='uncertain') AS uncertain,count(r.slot) FILTER(WHERE r.state='cancelled') AS cancelled,count(r.slot) FILTER(WHERE r.state NOT IN ('published','failed','uncertain','cancelled')) AS pending FROM platforms p LEFT JOIN receipts r ON p.platform=r.platform GROUP BY p.platform),
 formats AS (SELECT platform,kind,count(*) FILTER(WHERE state='published') AS published,count(*) FILTER(WHERE state='failed') AS failed,count(*) FILTER(WHERE state='uncertain') AS uncertain FROM receipts GROUP BY platform,kind),
 traffic AS (SELECT p.platform,coalesce(sum(t.views),0) AS views,coalesce(sum(t.views) FILTER(WHERE t.product_id<>'00000000-0000-0000-0000-000000000000'),0) AS product_views,coalesce(sum(t.purchase_clicks),0) AS clicks FROM platforms p LEFT JOIN public.ootd_traffic_daily t ON t.source=p.platform AND t.day BETWEEN start_on AND end_on GROUP BY p.platform)
 SELECT jsonb_build_object('as_of',now(),'start_on',start_on,'end_on',end_on,
 'delivery',(SELECT jsonb_agg(to_jsonb(d) ORDER BY platform) FROM delivery d),
 'formats',coalesce((SELECT jsonb_agg(to_jsonb(f) ORDER BY platform,kind) FROM formats f),'[]'::jsonb),
 'referrals',(SELECT jsonb_agg(to_jsonb(t) ORDER BY platform) FROM traffic t),
 'threads_evidence',public.ootd_threads_insights_groups(),
 'overview',ootd_private.social_analytics_rollup(start_on,end_on));
$body$;

-- Existing public report remains the only entrypoint and retains its Owner/session and range guards.
