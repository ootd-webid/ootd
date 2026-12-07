-- Owner-only social intelligence: delivery receipts, website referrals and measured Threads evidence.
CREATE FUNCTION ootd_private.social_intelligence_snapshot(start_on date,end_on date)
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
 'threads_evidence',public.ootd_threads_insights_groups());
$body$;
REVOKE ALL ON FUNCTION ootd_private.social_intelligence_snapshot(date,date) FROM public,anon,authenticated,service_role;
CREATE FUNCTION public.ootd_social_intelligence_report(start_on date,end_on date)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $body$
BEGIN
 IF auth.uid() IS NULL OR public.ootd_team_owner() IS DISTINCT FROM true THEN RAISE EXCEPTION 'owner_required' USING errcode='42501'; END IF;
 IF start_on IS NULL OR end_on IS NULL OR start_on>end_on OR end_on-start_on>89 OR start_on<(now() AT TIME ZONE 'Asia/Jakarta')::date-365 OR end_on>(now() AT TIME ZONE 'Asia/Jakarta')::date THEN RAISE EXCEPTION 'invalid_range' USING errcode='22023';END IF;
 RETURN ootd_private.social_intelligence_snapshot(start_on,end_on);
END;
$body$;
REVOKE ALL ON FUNCTION public.ootd_social_intelligence_report(date,date) FROM public,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ootd_social_intelligence_report(date,date) TO authenticated;
COMMENT ON FUNCTION public.ootd_social_intelligence_report(date,date) IS 'Owner only; delivery by scheduled local day; website referrals not attributed to individual posts; Threads evidence fixed rolling 30 days.';
