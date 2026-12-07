-- Read-only operational readiness, never requeue or send public content from this report.
CREATE FUNCTION ootd_private.operations_readiness_snapshot()
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $body$
WITH bounds AS (SELECT now() AS lo,now()+interval '72 hours' AS hi),cfg AS (SELECT * FROM public.ootd_social_settings WHERE id),
 days AS (SELECT d::date AS day FROM bounds b CROSS JOIN LATERAL generate_series(date_trunc('day',b.lo AT TIME ZONE 'Asia/Jakarta'),date_trunc('day',b.hi AT TIME ZONE 'Asia/Jakarta'),interval '1 day') d),
 calendar_times AS (SELECT DISTINCT d.day+t.tm::time AS local_slot FROM cfg c CROSS JOIN days d CROSS JOIN LATERAL (
 SELECT unnest(c.times) AS tm WHERE c.calendar IS NULL AND extract(isodow FROM d.day)::int=any(c.days)
 UNION SELECT v->>'time' FROM jsonb_array_elements(coalesce(c.calendar->'dates'->to_char(d.day,'YYYY-MM-DD'),c.calendar->'weekly'->extract(isodow FROM d.day)::text,'[]'::jsonb)) v WHERE c.calendar IS NOT NULL
 ) t WHERE t.tm~'^([01][0-9]|2[0-3]):[0-5][0-9]$'),
 expected_raw AS (
 SELECT t.local_slot AT TIME ZONE 'Asia/Jakarta' AS slot,r->>'channel' AS channel,r->>'kind' AS kind,'catalog' AS origin FROM cfg c CROSS JOIN calendar_times t CROSS JOIN LATERAL ootd_private.social_calendar_slots(c,t.local_slot) r
 UNION ALL SELECT (d.day+t.tm::time) AT TIME ZONE 'Asia/Jakarta','facebook',CASE WHEN cardinality(e.times)=3 AND t.tm=e.times[3] THEN 'photo' ELSE 'text' END,'editorial' FROM public.ootd_facebook_editorial_settings e CROSS JOIN days d CROSS JOIN LATERAL unnest(e.times) t(tm) WHERE e.id AND e.enabled
 UNION ALL SELECT (d.day+t.tm::time) AT TIME ZONE 'Asia/Jakarta','instagram','photo','editorial' FROM public.ootd_instagram_editorial_settings e CROSS JOIN days d CROSS JOIN LATERAL unnest(e.times) t(tm) WHERE e.id AND e.enabled
 UNION ALL SELECT (d.day+t.tm::time) AT TIME ZONE 'Asia/Jakarta','threads','auto','strategy' FROM public.ootd_threads_strategy e CROSS JOIN days d CROSS JOIN LATERAL unnest(e.times) t(tm) WHERE e.id AND e.enabled
 UNION ALL SELECT (d.day+e.publish_time) AT TIME ZONE 'Asia/Jakarta','journal','article','journal' FROM public.ootd_journal_settings e CROSS JOIN days d WHERE e.id AND e.enabled AND e.auto_publish
 ), expected AS (SELECT DISTINCT e.* FROM expected_raw e CROSS JOIN bounds b WHERE e.slot>=b.lo AND e.slot<b.hi),
 meta AS (
 SELECT q.slot,split_part(q.platform,'_',1) AS channel,q.content_kind AS kind,CASE WHEN q.editorial THEN 'editorial' ELSE 'catalog' END AS origin,
 CASE WHEN q.editorial AND q.content_kind='text' THEN length(btrim(q.caption))>=60 AND cardinality(q.media_paths)=0
 WHEN q.editorial AND q.content_kind='photo' THEN length(btrim(q.caption))>=60 AND cardinality(q.media_paths)=1 AND q.media_paths[1]=q.id::text||'.jpg' AND exists(SELECT 1 FROM storage.objects o WHERE o.bucket_id='ootd-instagram-editorial' AND o.name=q.id::text||'.jpg')
 WHEN NOT q.editorial AND exists(SELECT 1 FROM public.products p WHERE p.id=q.product_id AND p.status='active' AND p.deleted_at IS NULL AND p.affiliate_url=q.affiliate_url) THEN length(btrim(q.caption))>0 AND CASE WHEN q.content_kind='text' THEN cardinality(q.media_paths)=0 ELSE cardinality(q.media_paths)>0 AND NOT EXISTS(
 SELECT 1 FROM unnest(q.media_paths) x(path) LEFT JOIN public.product_images i ON i.product_id=q.product_id AND i.url=x.path CROSS JOIN LATERAL (SELECT public.ootd_cover_social_media(q.product_id,q.content_kind) AS paths) v
 WHERE public.ootd_social_media_resolve(CASE WHEN q.content_kind='reels' THEN 'product-videos' ELSE 'fashion-images' END,CASE WHEN q.content_kind='photo' AND coalesce(i.alt,'') LIKE 'Visual AI:%' AND cardinality(v.paths)=1 THEN v.paths[1] ELSE x.path END,CASE WHEN q.content_kind='reels' THEN 'reels' ELSE 'feed' END) IS NULL) END ELSE false END AS ready
 FROM public.ootd_social_queue q CROSS JOIN bounds b LEFT JOIN public.ootd_social_publications p ON p.queue_id=q.id WHERE q.slot>=b.lo AND q.slot<b.hi AND q.state='draft' AND q.archived_at IS NULL AND (p.state IS NULL OR p.state IN ('queued','preparing','retry','sending','submitted'))
 ), threads AS (
 SELECT q.slot,'threads' AS channel,q.content_kind AS kind,'strategy' AS origin,q.state='queued' AND length(btrim(q.caption))>0 AND (q.product_id IS NULL OR exists(SELECT 1 FROM public.products p WHERE p.id=q.product_id AND p.status='active' AND p.deleted_at IS NULL AND p.affiliate_url=q.affiliate_url)) AND
 CASE WHEN q.content_kind='text' THEN cardinality(q.media_paths)=0 ELSE cardinality(q.media_paths)>0 AND NOT EXISTS(SELECT 1 FROM unnest(q.media_paths) x(path) WHERE public.ootd_social_media_resolve(CASE WHEN q.content_kind='reels' THEN 'product-videos' ELSE 'fashion-images' END,x.path,CASE WHEN q.content_kind='reels' THEN q.video_rendition_profile ELSE 'feed' END) IS NULL) END AS ready
 FROM public.ootd_threads_queue q CROSS JOIN bounds b WHERE q.slot>=b.lo AND q.slot<b.hi AND q.state IN ('queued','generating')
 ), journal AS (
 SELECT j.slot,'journal' AS channel,'article' AS kind,'journal' AS origin,j.state='ready' AND exists(SELECT 1 FROM public.ootd_journal_articles a JOIN public.ootd_journal_audio_jobs n ON n.article_id=a.id AND n.article_revision=a.narration_revision AND n.state='ready' WHERE a.id=j.article_id AND a.revision=j.article_revision AND a.status='draft' AND exists(SELECT 1 FROM public.products p JOIN public.categories c ON c.id=p.category_id WHERE p.id=any(a.product_ids) AND p.status='active' AND p.deleted_at IS NULL AND c.is_visible)) AS ready FROM public.ootd_journal_jobs j CROSS JOIN bounds b WHERE j.slot>=b.lo AND j.slot<b.hi AND j.state IN ('generating','ready')
 ), drafts AS (SELECT * FROM meta UNION ALL SELECT * FROM threads UNION ALL SELECT * FROM journal),
 slots AS (SELECT e.*,CASE WHEN exists(SELECT 1 FROM drafts q WHERE q.channel=e.channel AND q.slot=e.slot AND q.origin=e.origin AND (q.kind=e.kind OR e.kind='auto') AND q.ready) THEN 'ready' WHEN exists(SELECT 1 FROM drafts q WHERE q.channel=e.channel AND q.slot=e.slot AND q.origin=e.origin AND (q.kind=e.kind OR e.kind='auto')) THEN 'pending' ELSE 'missing' END AS state FROM expected e),
 totals AS (SELECT channel,count(*) AS expected,count(*) FILTER(WHERE state='ready') AS ready,count(*) FILTER(WHERE state='pending') AS pending,count(*) FILTER(WHERE state='missing') AS missing FROM slots GROUP BY channel),
 comment_counts AS (SELECT split_part(platform,'_',1) AS channel,count(*) FILTER(WHERE comment_state='published') AS hashtag_or_legacy,count(*) FILTER(WHERE comment_state='uncertain') AS hashtag_uncertain,count(*) FILTER(WHERE link_comment_state='published') AS link_published,count(*) FILTER(WHERE link_comment_state='uncertain') AS link_uncertain FROM public.ootd_social_publications WHERE slot>=now()-interval '7 days' AND state='published' GROUP BY 1)
 SELECT jsonb_build_object('as_of',now(),'horizon_hours',72,'channels',coalesce((SELECT jsonb_agg(to_jsonb(t) ORDER BY channel) FROM totals t),'[]'::jsonb),'attention',coalesce((SELECT jsonb_agg(to_jsonb(s) ORDER BY slot,channel) FROM slots s WHERE state<>'ready'),'[]'::jsonb),'comments_7d',coalesce((SELECT jsonb_agg(to_jsonb(c) ORDER BY channel) FROM comment_counts c),'[]'::jsonb),'media_jobs',coalesce((SELECT jsonb_agg(to_jsonb(m) ORDER BY purpose,state) FROM (SELECT purpose,state,count(*) AS total FROM public.ootd_social_media_jobs GROUP BY purpose,state) m),'[]'::jsonb))
$body$;
REVOKE ALL ON FUNCTION ootd_private.operations_readiness_snapshot() FROM public,anon,authenticated,service_role;
CREATE FUNCTION public.ootd_operations_readiness_report()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $body$
BEGIN
 IF auth.uid() IS NULL OR public.ootd_team_owner() IS DISTINCT FROM true THEN RAISE EXCEPTION 'owner_required' USING errcode='42501';END IF;
 RETURN ootd_private.operations_readiness_snapshot();
END;
$body$;
REVOKE ALL ON FUNCTION public.ootd_operations_readiness_report() FROM public,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ootd_operations_readiness_report() TO authenticated;
COMMENT ON FUNCTION public.ootd_operations_readiness_report() IS 'Owner-only slot and asset readiness; not a delivery guarantee. Separate actual publication receipts from readiness.';
