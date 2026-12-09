-- Keep replacement media private and independent until every receipt is ready.
alter table public.ootd_draft_refresh_jobs add column media_state text not null default 'queued' check(media_state in ('queued','working','ready','failed')),
 add column media_attempts int not null default 0 check(media_attempts between 0 and 2),
 add column media_lease uuid,add column media_until timestamptz,add column editorial_path text,add column story_path text,
 add column audio_path text,add column audio_seconds int,add column audio_bytes int,add column audio_model text,add column audio_voice text;

-- A new asset name is bound to its exact candidate; existing canonical names remain valid.
alter table public.ootd_social_queue drop constraint facebook_editorial_payload;
alter table public.ootd_social_queue add constraint facebook_editorial_payload check(not editorial or (
 product_id is null and affiliate_url='' and cardinality(comment_hashtags)=0 and length(caption) between 60 and 600 and caption!~*'(https?://|www\.|#)'
 and ((platform='facebook_text' and content_kind='text' and cardinality(media_paths)=0)
 or (platform in ('instagram_feed','facebook_feed') and content_kind='photo' and cardinality(media_paths)=1
 and (media_paths[1]=id::text||'.jpg' or (split_part(media_paths[1],'/',1)=id::text and media_paths[1]~'^[a-f0-9-]{36}/[a-f0-9-]{36}\.jpg$'))))));
create function ootd_private.editorial_asset_current(q public.ootd_social_queue) returns boolean language sql stable security invoker set search_path='' as $asset$
 select coalesce(cardinality(q.media_paths)=1 and (q.media_paths[1]=q.id::text||'.jpg' or exists(
 select 1 from public.ootd_draft_refresh_jobs r where r.target=q.id and r.kind='editorial' and r.state='applied' and r.editorial_path=q.media_paths[1] and r.output->>'caption'=q.caption)),false)
$asset$;
revoke all on function ootd_private.editorial_asset_current(public.ootd_social_queue) from public,anon,authenticated,service_role;
grant execute on function ootd_private.editorial_asset_current(public.ootd_social_queue) to service_role;

CREATE OR REPLACE FUNCTION public.ootd_instagram_editorial_render_claim()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare j public.ootd_instagram_editorial_jobs%rowtype; fb public.ootd_facebook_editorial_jobs%rowtype; q public.ootd_social_queue%rowtype; t uuid;
begin
 select x.* into j from public.ootd_instagram_editorial_jobs x join public.ootd_social_queue sq on sq.id=x.queue_id join public.ootd_instagram_editorial_settings e on e.id
 where e.enabled and x.state='ready' and sq.state='draft' and sq.archived_at is null and sq.slot>now() and x.render_attempts<5 and (x.render_until is null or x.render_until<now())
 and sq.media_paths[1]=sq.id::text||'.jpg' and not exists(select 1 from storage.objects o where o.bucket_id='ootd-instagram-editorial' and o.name=sq.media_paths[1])
 order by x.slot limit 1 for update of x skip locked;
 if not found then
  select x.* into fb from public.ootd_facebook_editorial_jobs x join public.ootd_social_queue sq on sq.id=x.queue_id join public.ootd_facebook_editorial_settings e on e.id
  where e.enabled and cardinality(e.times)=3 and to_char(x.slot at time zone 'Asia/Jakarta','HH24:MI')=e.times[3] and x.state='ready' and sq.editorial and sq.platform='facebook_feed' and sq.content_kind='photo' and sq.state='draft' and sq.archived_at is null and sq.slot>now() and x.render_attempts<5 and (x.render_until is null or x.render_until<now())
  and sq.media_paths[1]=sq.id::text||'.jpg' and not exists(select 1 from storage.objects o where o.bucket_id='ootd-instagram-editorial' and o.name=sq.media_paths[1])
  order by x.slot limit 1 for update of x skip locked;
  if not found then return null;end if;
  select * into q from public.ootd_social_queue where id=fb.queue_id;
  t:=gen_random_uuid();
  update public.ootd_facebook_editorial_jobs set render_lease=t,render_until=now()+interval '10 minutes',render_attempts=render_attempts+1 where slot=fb.slot;
  return jsonb_build_object('id',q.id,'lease',t,'caption',q.caption,'style',fb.style);
 end if;
 select * into q from public.ootd_social_queue where id=j.queue_id;
 t:=gen_random_uuid();
 update public.ootd_instagram_editorial_jobs set render_lease=t,render_until=now()+interval '10 minutes',render_attempts=render_attempts+1 where slot=j.slot;
 return jsonb_build_object('id',q.id,'lease',t,'caption',q.caption,'style',j.style);
end $function$;

CREATE OR REPLACE FUNCTION public.ootd_instagram_editorial_status(day date)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select jsonb_build_object('settings',(select to_jsonb(s)-'id'-'enabled_since' from public.ootd_instagram_editorial_settings s where id),'queue',coalesce((select jsonb_agg(to_jsonb(r) order by r.slot) from (select j.slot,j.style,j.state,j.provider,j.error_code,q.caption,q.id as queue_id,q.media_paths[1] as media_path,exists(select 1 from storage.objects o where o.bucket_id='ootd-instagram-editorial' and o.name=q.media_paths[1]) as media_ready,p.state as publication_state,p.remote_id,p.error_code as publication_error from public.ootd_instagram_editorial_jobs j left join public.ootd_social_queue q on q.id=j.queue_id left join public.ootd_social_publications p on p.queue_id=q.id where (j.slot at time zone 'Asia/Jakarta')::date=day)r),'[]'::jsonb))
$function$;

CREATE OR REPLACE FUNCTION public.ootd_story_render_claim()
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE j public.ootd_story_jobs%rowtype;t uuid;
BEGIN
 SELECT s.* INTO j FROM public.ootd_story_jobs s WHERE s.state='rendering' AND s.render_attempts<5 AND (s.render_until IS NULL OR s.render_until<now())
 AND ootd_private.story_source_current(s,false) AND ((s.media_kind='photo' AND (EXISTS(SELECT 1 FROM storage.objects o WHERE o.bucket_id='ootd-instagram-editorial' AND o.name=(select q.media_paths[1] from public.ootd_social_queue q where q.id=s.queue_id))
 OR EXISTS(SELECT 1 FROM public.ootd_social_queue q WHERE q.id=s.queue_id AND q.platform='facebook_text')))
 OR (s.media_kind='video' AND EXISTS(SELECT 1 FROM storage.objects o WHERE o.bucket_id='ootd-social-media' AND o.name=s.source_video_path)))
 ORDER BY s.slot LIMIT 1 FOR UPDATE SKIP LOCKED;
 IF NOT FOUND THEN RETURN NULL;END IF;
 t:=gen_random_uuid();
 UPDATE public.ootd_story_jobs SET render_lease=t,render_until=now()+interval '10 minutes',render_attempts=render_attempts+1,updated_at=now() WHERE queue_id=j.queue_id;
 RETURN jsonb_build_object('id',j.queue_id,'lease',t,'source',case when j.media_kind='video' then j.source_video_path else (select q.media_paths[1] from public.ootd_social_queue q where q.id=j.queue_id) end,'kind',case when exists(select 1 from public.ootd_social_queue q where q.id=j.queue_id and q.platform='facebook_text') then 'text' else j.media_kind end,
 'caption',(select q.caption from public.ootd_social_queue q where q.id=j.queue_id and q.platform='facebook_text'));
END $function$;

CREATE OR REPLACE FUNCTION ootd_private.operations_readiness_snapshot()
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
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
 WHEN q.editorial AND q.content_kind='photo' THEN length(btrim(q.caption))>=60 AND cardinality(q.media_paths)=1 AND ootd_private.editorial_asset_current(q) AND exists(SELECT 1 FROM storage.objects o WHERE o.bucket_id='ootd-instagram-editorial' AND o.name=q.media_paths[1])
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
$function$;

CREATE OR REPLACE FUNCTION ootd_private.social_publication_eligible(q ootd_social_queue)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare cfg public.ootd_social_settings%rowtype; since timestamptz;
begin
 select enabled_since into since from public.ootd_social_publish_control where id;
 select * into cfg from public.ootd_social_settings where id;
 return coalesce(since is not null and cfg.enabled and q.slot>=since and q.slot<=now()
  and q.slot>now()-interval '15 minutes' and q.state='draft' and q.archived_at is null
  and (case when q.editorial and q.platform='instagram_feed' then exists(select 1 from public.ootd_instagram_editorial_settings e join public.ootd_instagram_editorial_jobs j on j.queue_id=q.id where e.id and e.enabled and j.state='ready' and q.slot=j.slot and q.slot>=e.enabled_since and to_char(q.slot at time zone 'Asia/Jakarta','HH24:MI')=any(e.times) and not exists(select 1 from ootd_private.social_calendar_slots(cfg,q.slot at time zone 'Asia/Jakarta') r where r->>'channel'='instagram')) when q.editorial then exists(select 1 from public.ootd_facebook_editorial_settings e join public.ootd_facebook_editorial_jobs j on j.queue_id=q.id where e.id and e.enabled and j.state='ready' and q.slot=j.slot and q.slot>=e.enabled_since and to_char(q.slot at time zone 'Asia/Jakarta','HH24:MI')=any(e.times) and not exists(select 1 from ootd_private.social_calendar_slots(cfg,q.slot at time zone 'Asia/Jakarta') r where r->>'channel'='facebook')) else ootd_private.social_draft_matches(cfg,q) end)
  and exists(select 1 from public.ootd_social_connection c where c.id and c.state='valid'
    and (c.expires_at is null or c.expires_at>now()) and (c.data_expires_at is null or c.data_expires_at>now()))
  and (case when q.editorial and q.platform='instagram_feed' then q.content_kind='photo' and q.product_id is null and q.affiliate_url='' and cardinality(q.media_paths)=1 and ootd_private.editorial_asset_current(q) and cardinality(q.comment_hashtags)=0 and length(q.caption) between 60 and 600 and q.caption!~*'(https?://|www\.|#)' and exists(select 1 from storage.objects o where o.bucket_id='ootd-instagram-editorial' and o.name=q.media_paths[1]) when q.editorial and q.platform='facebook_feed' then q.content_kind='photo' and q.product_id is null and q.affiliate_url='' and cardinality(q.media_paths)=1 and ootd_private.editorial_asset_current(q) and cardinality(q.comment_hashtags)=0 and length(q.caption) between 60 and 600 and q.caption!~*'(https?://|www\\.|#)' and exists(select 1 from storage.objects o where o.bucket_id='ootd-instagram-editorial' and o.name=q.media_paths[1]) and exists(select 1 from public.ootd_facebook_editorial_settings e where e.id and e.enabled and cardinality(e.times)=3 and to_char(q.slot at time zone 'Asia/Jakarta','HH24:MI')=e.times[3]) when q.editorial then q.platform='facebook_text' and q.content_kind='text' and q.product_id is null and q.affiliate_url='' and cardinality(q.media_paths)=0 and cardinality(q.comment_hashtags)=0 and length(q.caption) between 60 and 600 and q.caption!~*'(https?://|www\.|#)' else exists(select 1 from public.products p where p.id=q.product_id and p.status='active' and p.deleted_at is null and p.affiliate_url=q.affiliate_url) end),false);
end $function$;

CREATE OR REPLACE FUNCTION ootd_private.story_source_current(j ootd_story_jobs, confirmed boolean)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 SELECT (j.media_kind='photo' AND EXISTS(SELECT 1 FROM public.ootd_story_control c JOIN public.ootd_social_queue q ON q.id=j.queue_id
 JOIN public.ootd_instagram_editorial_settings e ON e.id AND e.enabled
 JOIN public.ootd_instagram_editorial_jobs x ON x.queue_id=q.id AND x.state='ready' AND x.slot=q.slot
 WHERE c.id AND c.enabled AND j.slot>=c.enabled_since AND q.revision=j.draft_revision AND q.slot=j.slot AND q.slot>now()-interval '12 hours'
 AND q.editorial AND q.platform='instagram_feed' AND q.content_kind='photo' AND q.product_id IS NULL AND q.affiliate_url=''
 AND q.archived_at IS NULL AND q.state='draft' AND to_char(q.slot AT TIME ZONE 'Asia/Jakarta','HH24:MI')=any(e.times)
 AND cardinality(q.media_paths)=1 AND ootd_private.editorial_asset_current(q)
 AND (NOT confirmed OR EXISTS(SELECT 1 FROM public.ootd_social_publications p WHERE p.queue_id=q.id AND p.draft_revision=q.revision AND p.platform=q.platform AND p.state='published' AND p.remote_id~'^[0-9]{1,100}$' AND p.published_at>=c.enabled_since))))
 OR (j.media_kind='video' AND EXISTS(
 SELECT 1 FROM public.ootd_story_control c
 JOIN public.ootd_social_queue q ON q.id=j.queue_id
 JOIN public.products pr ON pr.id=q.product_id
 WHERE c.id AND c.enabled AND j.slot>=c.enabled_since AND q.revision=j.draft_revision AND q.slot=j.slot
 AND q.slot>now()-interval '12 hours' AND q.platform='instagram_reels' AND q.content_kind='reels'
 AND NOT q.editorial AND q.state='draft' AND q.archived_at IS NULL AND cardinality(q.media_paths)=1
 AND pr.status='active' AND pr.deleted_at IS NULL AND pr.affiliate_url=q.affiliate_url
 AND q.media_paths[1]=ANY(pr.video_paths) AND q.caption~*'#afiliasi'
 AND j.source_video_path=public.ootd_social_media_resolve('product-videos',q.media_paths[1],'reels')
 AND (NOT confirmed OR EXISTS(SELECT 1 FROM public.ootd_social_publications p
 WHERE p.queue_id=q.id AND p.draft_revision=q.revision AND p.platform=q.platform AND p.state='published'
 AND p.remote_id~'^[0-9]{1,100}$' AND p.published_at>=c.enabled_since))
 ))
 OR EXISTS(
 SELECT 1 FROM public.ootd_story_control c
 JOIN public.ootd_social_queue q ON q.id=j.queue_id
 WHERE c.id AND c.facebook_enabled AND j.slot>=c.facebook_enabled_since
 AND q.slot=j.slot AND q.revision=j.draft_revision AND q.slot>now()-interval '12 hours'
 AND q.state='draft' AND q.archived_at IS NULL
 AND ((j.media_kind='photo' AND q.platform='facebook_text' AND q.content_kind='text' AND q.editorial
 AND q.product_id IS NULL AND q.affiliate_url='' AND cardinality(q.media_paths)=0
 AND char_length(q.caption) BETWEEN 60 AND 600 AND q.caption !~* '(https?://|www\\.|#)'
 AND EXISTS(SELECT 1 FROM public.ootd_facebook_editorial_jobs x WHERE x.queue_id=q.id AND x.slot=q.slot AND x.state='ready'))
 OR (j.media_kind='photo' AND q.platform='facebook_feed' AND q.content_kind='photo' AND q.editorial
 AND q.product_id IS NULL AND q.affiliate_url='' AND cardinality(q.media_paths)=1 AND ootd_private.editorial_asset_current(q)
 AND EXISTS(SELECT 1 FROM public.ootd_facebook_editorial_jobs x WHERE x.queue_id=q.id AND x.slot=q.slot AND x.state='ready'))
 OR (j.media_kind='video' AND q.platform='facebook_reels' AND q.content_kind='reels' AND NOT q.editorial
 AND cardinality(q.media_paths)=1 AND q.caption~*'#afiliasi'
 AND EXISTS(SELECT 1 FROM public.products pr WHERE pr.id=q.product_id AND pr.status='active' AND pr.deleted_at IS NULL
 AND pr.affiliate_url=q.affiliate_url AND q.media_paths[1]=ANY(pr.video_paths))
 AND j.source_video_path=public.ootd_social_media_resolve('product-videos',q.media_paths[1],'reels')))
 AND (NOT confirmed OR EXISTS(SELECT 1 FROM public.ootd_social_publications p
 WHERE p.queue_id=q.id AND p.draft_revision=q.revision AND p.platform=q.platform AND p.state='published'
 AND p.remote_id~'^[0-9_]{1,100}$' AND p.published_at>=c.facebook_enabled_since))
 )
$function$;

CREATE OR REPLACE FUNCTION public.ootd_story_tick()
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE j public.ootd_story_jobs%rowtype;req bigint;
BEGIN
 IF NOT pg_try_advisory_xact_lock(704481131::bigint) THEN RETURN NULL;END IF;
 UPDATE public.ootd_story_jobs SET state='uncertain',error_code='story_send_unknown',updated_at=now() WHERE state='sending' AND updated_at<now()-interval '5 minutes';
 UPDATE public.ootd_story_jobs SET state=CASE WHEN attempts<3 THEN 'ready' ELSE 'failed' END,error_code='story_prepare_timeout',ticket=NULL,dispatched_at=NULL,updated_at=now() WHERE state='preparing' AND updated_at<now()-interval '5 minutes';
 UPDATE public.ootd_story_jobs s SET state='cancelled',error_code='story_source_unavailable',updated_at=now() WHERE state IN ('rendering','ready') AND NOT ootd_private.story_source_current(s,false);
 UPDATE public.ootd_story_jobs SET state='failed',error_code='story_render_exhausted',updated_at=now() WHERE state='rendering' AND render_attempts>=5 AND render_until<now();
 IF NOT EXISTS(SELECT 1 FROM public.ootd_story_control WHERE id AND (enabled OR facebook_enabled)) THEN RETURN NULL;END IF;
 INSERT INTO public.ootd_story_jobs(queue_id,draft_revision,slot)
 SELECT q.id,q.revision,q.slot FROM public.ootd_social_queue q JOIN public.ootd_story_control c ON c.id AND c.enabled
 JOIN public.ootd_instagram_editorial_settings e ON e.id AND e.enabled
 JOIN public.ootd_instagram_editorial_jobs x ON x.queue_id=q.id AND x.state='ready' AND x.slot=q.slot
 WHERE q.editorial AND q.platform='instagram_feed' AND q.content_kind='photo' AND q.product_id IS NULL AND q.affiliate_url='' AND q.state='draft' AND q.archived_at IS NULL
 AND q.slot>=c.enabled_since AND q.slot>now()-interval '12 hours' AND q.slot<now()+interval '72 hours'
 AND to_char(q.slot AT TIME ZONE 'Asia/Jakarta','HH24:MI')=any(e.times)
 ON CONFLICT DO NOTHING;
 INSERT INTO public.ootd_story_jobs(queue_id,draft_revision,slot,media_kind,source_video_path)
 SELECT q.id,q.revision,q.slot,'video',rendered.path
 FROM public.ootd_social_queue q JOIN public.ootd_story_control c ON c.id AND c.enabled
 JOIN public.products pr ON pr.id=q.product_id
 CROSS JOIN LATERAL (SELECT public.ootd_social_media_resolve('product-videos',q.media_paths[1],'reels') AS path) rendered
 WHERE q.platform='instagram_reels' AND NOT EXISTS(SELECT 1 FROM public.ootd_scheduled_caption_jobs cj WHERE cj.queue_id=q.id AND cj.draft_revision=q.revision AND cj.state IN ('queued','generating') AND q.slot>now()+interval '2 hours') AND q.content_kind='reels' AND NOT q.editorial AND q.state='draft'
 AND q.archived_at IS NULL AND q.slot>=c.enabled_since AND q.slot>now()-interval '12 hours' AND q.slot<now()+interval '72 hours'
 AND cardinality(q.media_paths)=1 AND q.media_paths[1]=ANY(pr.video_paths)
 AND pr.status='active' AND pr.deleted_at IS NULL AND pr.affiliate_url=q.affiliate_url AND q.caption~*'#afiliasi'
 AND rendered.path IS NOT NULL
 ON CONFLICT DO NOTHING;
 INSERT INTO public.ootd_story_jobs(queue_id,draft_revision,slot)
 SELECT q.id,q.revision,q.slot FROM public.ootd_social_queue q JOIN public.ootd_story_control c ON c.id AND c.facebook_enabled
 JOIN public.ootd_facebook_editorial_jobs x ON x.queue_id=q.id AND x.state='ready' AND x.slot=q.slot
 WHERE q.platform='facebook_feed' AND q.editorial AND q.content_kind='photo' AND q.product_id IS NULL AND q.affiliate_url=''
 AND q.state='draft' AND q.archived_at IS NULL AND cardinality(q.media_paths)=1 AND ootd_private.editorial_asset_current(q)
 AND q.slot>=c.facebook_enabled_since AND q.slot>now()-interval '12 hours' AND q.slot<now()+interval '72 hours'
 ON CONFLICT DO NOTHING;
 INSERT INTO public.ootd_story_jobs(queue_id,draft_revision,slot,media_kind,source_video_path)
 SELECT q.id,q.revision,q.slot,'video',rendered.path
 FROM public.ootd_social_queue q JOIN public.ootd_story_control c ON c.id AND c.facebook_enabled
 JOIN public.products pr ON pr.id=q.product_id
 CROSS JOIN LATERAL (SELECT public.ootd_social_media_resolve('product-videos',q.media_paths[1],'reels') AS path) rendered
 WHERE q.platform='facebook_reels' AND NOT EXISTS(SELECT 1 FROM public.ootd_scheduled_caption_jobs cj WHERE cj.queue_id=q.id AND cj.draft_revision=q.revision AND cj.state IN ('queued','generating') AND q.slot>now()+interval '2 hours') AND q.content_kind='reels' AND NOT q.editorial AND q.state='draft'
 AND q.archived_at IS NULL AND q.slot>=c.facebook_enabled_since AND q.slot>now()-interval '12 hours' AND q.slot<now()+interval '72 hours'
 AND cardinality(q.media_paths)=1 AND q.media_paths[1]=ANY(pr.video_paths)
 AND pr.status='active' AND pr.deleted_at IS NULL AND pr.affiliate_url=q.affiliate_url AND q.caption~*'#afiliasi'
 AND rendered.path IS NOT NULL ON CONFLICT DO NOTHING;
 INSERT INTO public.ootd_story_jobs(queue_id,draft_revision,slot)
 SELECT q.id,q.revision,q.slot FROM public.ootd_social_queue q JOIN public.ootd_story_control c ON c.id AND c.facebook_enabled
 JOIN public.ootd_facebook_editorial_jobs x ON x.queue_id=q.id AND x.slot=q.slot AND x.state='ready'
 WHERE q.platform='facebook_text' AND q.editorial AND q.content_kind='text' AND q.product_id IS NULL AND q.affiliate_url=''
 AND q.state='draft' AND q.archived_at IS NULL AND cardinality(q.media_paths)=0
 AND char_length(q.caption) BETWEEN 60 AND 600 AND q.caption !~* '(https?://|www\\.|#)'
 AND q.slot>=c.facebook_enabled_since AND q.slot>now()-interval '12 hours' AND q.slot<now()+interval '72 hours'
 ON CONFLICT DO NOTHING;
 SELECT s.* INTO j FROM public.ootd_story_jobs s WHERE state='ready' AND attempts<3 AND (dispatched_at IS NULL OR dispatched_at<now()-interval '3 minutes')
 AND ootd_private.story_source_current(s,true) AND EXISTS(SELECT 1 FROM storage.objects o WHERE o.bucket_id='ootd-story-media' AND o.name=s.asset_path)
 ORDER BY s.slot LIMIT 1 FOR UPDATE SKIP LOCKED;
 IF NOT FOUND THEN RETURN NULL;END IF;
 UPDATE public.ootd_story_jobs SET ticket=gen_random_uuid(),dispatched_at=now(),updated_at=now() WHERE queue_id=j.queue_id RETURNING * INTO j;
 SELECT net.http_post(url:='https://iwpnvfoyjxhgaiegnaza.supabase.co/functions/v1/ootd-social',
 headers:=jsonb_build_object('Content-Type','application/json','x-ootd-story-ticket',j.ticket::text),body:='{"action":"publish_story"}'::jsonb,timeout_milliseconds:=90000) INTO req;
 RETURN req;
END $function$;

-- Existing OIDC-protected media worker claims one immutable candidate at a time.
create function public.ootd_refresh_media_claim(kind_value text) returns jsonb language plpgsql security invoker set search_path='' as $claim$
declare j public.ootd_draft_refresh_jobs%rowtype; src jsonb; q public.ootd_social_queue%rowtype;
begin
 if kind_value not in ('editorial','journal') then return null;end if;
 update public.ootd_draft_refresh_jobs set media_state='failed',media_lease=null,media_until=null,reason='media_attempts_exhausted' where state='candidate' and media_state='working' and media_until<now() and media_attempts>=2;
 select * into j from public.ootd_draft_refresh_jobs where kind=kind_value and state='candidate' and slot>now()+interval '6 hours'
 and media_attempts<2 and (media_state='queued' or (media_state='working' and media_until<now())) order by slot,id limit 1 for update skip locked;
 if not found then return null;end if;
 src:=ootd_private.refresh_source(j.kind,j.target);
 if src is null or src->>'snapshot' is distinct from j.snapshot then update public.ootd_draft_refresh_jobs set state='cancelled',reason='source_changed',media_lease=null,media_until=null where id=j.id;return null;end if;
 update public.ootd_draft_refresh_jobs set media_state='working',media_attempts=media_attempts+1,media_lease=gen_random_uuid(),media_until=now()+interval '20 minutes' where id=j.id returning * into j;
 if kind_value='journal' then return jsonb_build_object('id',j.id,'lease',j.media_lease,'title',j.output->>'title','body',j.output->>'body','topic',j.output->>'topic');end if;
 select * into q from public.ootd_social_queue where id=j.target;
 return jsonb_build_object('id',j.id,'target',j.target,'lease',j.media_lease,'caption',j.output->>'caption','style',src->>'style','photo',q.content_kind='photo');
end $claim$;

create function public.ootd_refresh_media_allowed(target_job uuid,claim uuid,kind_value text) returns boolean language sql stable security invoker set search_path='' as $allowed$
 select exists(select 1 from public.ootd_draft_refresh_jobs j where id=target_job and kind=kind_value and state='candidate' and media_state='working' and media_lease=claim and media_until>now() and slot>now()+interval '6 hours' and ootd_private.refresh_source(j.kind,j.target)->>'snapshot'=j.snapshot)
$allowed$;

create function public.ootd_refresh_media_finish(target_job uuid,claim uuid,code text default null,seconds integer default null,size_bytes integer default null,tts_model text default null,tts_voice text default null) returns boolean language plpgsql security invoker set search_path='' as $finish$
declare j public.ootd_draft_refresh_jobs%rowtype; photo boolean; ep text; sp text; ap text;
begin
 select * into j from public.ootd_draft_refresh_jobs where id=target_job for update;
 if not found or not public.ootd_refresh_media_allowed(target_job,claim,j.kind) then return false;end if;
 if code is not null then
  update public.ootd_draft_refresh_jobs set media_state=case when media_attempts>=2 then 'failed' else 'queued' end,media_lease=null,media_until=null,reason=case when code~'^[a-z0-9_]{1,80}$' then code else 'media_failed' end where id=target_job;
  return true;
 end if;
 if j.kind='editorial' then
  select content_kind='photo' into photo from public.ootd_social_queue where id=j.target;
  sp:=j.target::text||'/'||claim::text||'.jpg';
  if photo then ep:=sp;end if;
  if not exists(select 1 from storage.objects where bucket_id='ootd-story-media' and name=sp) or (photo and not exists(select 1 from storage.objects where bucket_id='ootd-instagram-editorial' and name=ep)) then return false;end if;
 elsif j.kind='journal' then
  ap:=target_job::text||'/'||claim::text||'.mp3';
  if seconds is null or seconds not between 1 and 900 or size_bytes is null or size_bytes not between 128 and 8000000 or tts_model is null or tts_voice is null or not exists(select 1 from storage.objects where bucket_id='ootd-journal-audio' and name=ap) then return false;end if;
 else return false;end if;
 update public.ootd_draft_refresh_jobs set media_state='ready',media_lease=null,media_until=null,editorial_path=ep,story_path=sp,audio_path=ap,audio_seconds=seconds,audio_bytes=size_bytes,audio_model=tts_model,audio_voice=tts_voice,reason=null where id=target_job;
 return true;
end $finish$;
revoke all on function public.ootd_refresh_media_claim(text),public.ootd_refresh_media_allowed(uuid,uuid,text),public.ootd_refresh_media_finish(uuid,uuid,text,integer,integer,text,text) from public,anon,authenticated,service_role;
grant execute on function public.ootd_refresh_media_claim(text),public.ootd_refresh_media_allowed(uuid,uuid,text),public.ootd_refresh_media_finish(uuid,uuid,text,integer,integer,text,text) to service_role;

-- Swap candidate content and verified media together, or leave the original intact.
create function public.ootd_refresh_media_apply(target_job uuid) returns text language plpgsql security invoker set search_path='' as $apply$
declare j public.ootd_draft_refresh_jobs%rowtype; q public.ootd_social_queue%rowtype; s public.ootd_story_jobs%rowtype; a public.ootd_journal_articles%rowtype; p public.ootd_journal_jobs%rowtype; src jsonb; new_rev bigint; new_audio_rev bigint;
begin
 perform pg_advisory_xact_lock(704481122::bigint);
 perform pg_advisory_xact_lock(704481124::bigint);
 perform pg_advisory_xact_lock(704481131::bigint);
 select * into j from public.ootd_draft_refresh_jobs where id=target_job and kind in ('editorial','journal') and state='candidate' and media_state='ready' for update;
 if not found then return 'not_ready';end if;
 if j.kind='editorial' then
  select * into q from public.ootd_social_queue where id=j.target for update;
  if not found then return 'source_changed';end if;
  perform 1 from public.ootd_instagram_editorial_jobs where queue_id=q.id for update;
  perform 1 from public.ootd_facebook_editorial_jobs where queue_id=q.id for update;
  if exists(select 1 from public.ootd_instagram_editorial_jobs where queue_id=q.id and render_until>now()) or exists(select 1 from public.ootd_facebook_editorial_jobs where queue_id=q.id and render_until>now()) then return 'media_locked';end if;
  select * into s from public.ootd_story_jobs where queue_id=q.id for update;
  if found and (s.state not in ('ready','rendering') or s.media_kind<>'photo' or s.draft_revision<>q.revision or s.ticket is not null or s.attempts<>0 or s.remote_id is not null or s.container_id is not null or s.provider_post_id is not null or s.render_until>now()) then return 'media_locked';end if;
 else
  select * into p from public.ootd_journal_jobs where article_id=j.target and state='ready' for update;
  if not found then return 'source_changed';end if;
  select * into a from public.ootd_journal_articles where id=j.target for update;
  if not found then return 'source_changed';end if;
  perform 1 from public.products where id=any(a.product_ids) order by id for share;
 end if;
 src:=ootd_private.refresh_source(j.kind,j.target);
 if src is null or src->>'snapshot' is distinct from j.snapshot then update public.ootd_draft_refresh_jobs set state='cancelled',reason='source_changed' where id=j.id;return 'source_changed';end if;
 if j.kind='editorial' then
  if j.story_path is null or not exists(select 1 from storage.objects where bucket_id='ootd-story-media' and name=j.story_path) or (q.content_kind='photo' and (j.editorial_path is null or not exists(select 1 from storage.objects where bucket_id='ootd-instagram-editorial' and name=j.editorial_path))) then return 'media_missing';end if;
  update public.ootd_social_queue set caption=j.output->>'caption',media_paths=case when q.content_kind='photo' then array[j.editorial_path] else '{}'::text[] end where id=q.id returning revision into new_rev;
  update public.ootd_instagram_editorial_jobs set provider=j.provider where queue_id=q.id;
  update public.ootd_facebook_editorial_jobs set provider=j.provider where queue_id=q.id;
  update public.ootd_draft_refresh_jobs set state='applied',reason=null,finished_at=now() where id=j.id;
  if s.queue_id is not null then
   update public.ootd_story_jobs set draft_revision=new_rev,asset_path=j.story_path,state='ready',render_lease=null,render_until=null,error_code=null,updated_at=now() where queue_id=q.id returning * into s;
   if not ootd_private.story_source_current(s,false) then raise exception 'refresh_story_revision_invalid';end if;
  end if;
 else
  if j.audio_path is null or not exists(select 1 from storage.objects where bucket_id='ootd-journal-audio' and name=j.audio_path) then return 'media_missing';end if;
  if exists(select 1 from public.ootd_journal_articles other where other.id<>a.id and lower(other.title)=lower(j.output->>'title')) then return 'duplicate_title';end if;
  -- Preserve article ID, slug, product set and slot. The existing article trigger
  -- creates the next audio revision; attach the independently verified audio.
  update public.ootd_journal_articles set title=j.output->>'title',excerpt=j.output->>'excerpt',body=j.output->>'body',topic=j.output->>'topic' where id=a.id returning revision,narration_revision into new_rev,new_audio_rev;
  if new_audio_rev<>a.narration_revision+1 then raise exception 'refresh_audio_revision_invalid';end if;
  update public.ootd_journal_audio_jobs set state='ready',storage_path=j.audio_path,duration_seconds=j.audio_seconds,bytes=j.audio_bytes,model=j.audio_model,voice=j.audio_voice,lease=null,lease_until=null,error_code=null
  where article_id=a.id and article_revision=new_audio_rev and state='queued';
  if not found then raise exception 'refresh_audio_receipt_missing';end if;
  update public.ootd_journal_jobs set article_revision=new_rev,provider=j.provider,error_code=null where day=p.day;
  update public.ootd_draft_refresh_jobs set state='applied',reason=null,finished_at=now() where id=j.id;
 end if;
 return 'applied';
end $apply$;
revoke all on function public.ootd_refresh_media_apply(uuid) from public,anon,authenticated,service_role;
grant execute on function public.ootd_refresh_media_apply(uuid) to service_role;

create function ootd_private.refresh_media_apply_ready() returns void language plpgsql security invoker set search_path='' as $ready$
declare job_id uuid; result text;
begin
 select id into job_id from public.ootd_draft_refresh_jobs where state='candidate' and kind in ('editorial','journal') and media_state='ready' and slot>now()+interval '6 hours' and coalesce(reason,'') not in ('source_changed','duplicate_title','media_missing') order by slot,id limit 1;
 if job_id is null then return;end if;
 result:=public.ootd_refresh_media_apply(job_id);
 if result<>'applied' and result<>'not_ready' then update public.ootd_draft_refresh_jobs set reason=result where id=job_id and state='candidate';end if;
end $ready$;
revoke all on function ootd_private.refresh_media_apply_ready() from public,anon,authenticated,service_role;
grant execute on function ootd_private.refresh_media_apply_ready() to service_role;
CREATE OR REPLACE FUNCTION ootd_private.social_schedule_drafts()
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare local_slot timestamp:=date_trunc('minute',now() at time zone 'Asia/Jakarta');
begin
 if extract(minute from local_slot)::integer%15=0 then perform ootd_private.social_prepare_window(local_slot);
 else perform ootd_private.social_schedule_minute(local_slot);end if;
 begin perform ootd_private.scheduled_caption_tick();exception when others then raise warning 'scheduled caption dispatch unavailable';end;
 begin perform ootd_private.draft_refresh_tick();exception when others then raise warning 'draft refresh dispatch unavailable';end;
 begin perform ootd_private.draft_refresh_apply_ready();exception when others then raise warning 'draft refresh apply deferred';end;
 begin perform ootd_private.refresh_media_apply_ready();exception when others then raise warning 'refresh media apply deferred';end;
end $function$;
