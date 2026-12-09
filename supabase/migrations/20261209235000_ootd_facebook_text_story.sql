-- A text-only editorial Story is a derived JPEG of the exact caption revision, not a new AI-generated text.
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
 AND cardinality(q.media_paths)=1 AND q.media_paths[1]=q.id::text||'.jpg'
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
 AND q.product_id IS NULL AND q.affiliate_url='' AND q.media_paths=array[q.id::text||'.jpg']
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
 WHERE q.platform='instagram_reels' AND q.content_kind='reels' AND NOT q.editorial AND q.state='draft'
 AND q.archived_at IS NULL AND q.slot>=c.enabled_since AND q.slot>now()-interval '12 hours' AND q.slot<now()+interval '72 hours'
 AND cardinality(q.media_paths)=1 AND q.media_paths[1]=ANY(pr.video_paths)
 AND pr.status='active' AND pr.deleted_at IS NULL AND pr.affiliate_url=q.affiliate_url AND q.caption~*'#afiliasi'
 AND rendered.path IS NOT NULL
 ON CONFLICT DO NOTHING;
 INSERT INTO public.ootd_story_jobs(queue_id,draft_revision,slot)
 SELECT q.id,q.revision,q.slot FROM public.ootd_social_queue q JOIN public.ootd_story_control c ON c.id AND c.facebook_enabled
 JOIN public.ootd_facebook_editorial_jobs x ON x.queue_id=q.id AND x.state='ready' AND x.slot=q.slot
 WHERE q.platform='facebook_feed' AND q.editorial AND q.content_kind='photo' AND q.product_id IS NULL AND q.affiliate_url=''
 AND q.state='draft' AND q.archived_at IS NULL AND q.media_paths=array[q.id::text||'.jpg']
 AND q.slot>=c.facebook_enabled_since AND q.slot>now()-interval '12 hours' AND q.slot<now()+interval '72 hours'
 ON CONFLICT DO NOTHING;
 INSERT INTO public.ootd_story_jobs(queue_id,draft_revision,slot,media_kind,source_video_path)
 SELECT q.id,q.revision,q.slot,'video',rendered.path
 FROM public.ootd_social_queue q JOIN public.ootd_story_control c ON c.id AND c.facebook_enabled
 JOIN public.products pr ON pr.id=q.product_id
 CROSS JOIN LATERAL (SELECT public.ootd_social_media_resolve('product-videos',q.media_paths[1],'reels') AS path) rendered
 WHERE q.platform='facebook_reels' AND q.content_kind='reels' AND NOT q.editorial AND q.state='draft'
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
CREATE OR REPLACE FUNCTION public.ootd_story_render_claim()
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE j public.ootd_story_jobs%rowtype;t uuid;
BEGIN
 SELECT s.* INTO j FROM public.ootd_story_jobs s WHERE s.state='rendering' AND s.render_attempts<5 AND (s.render_until IS NULL OR s.render_until<now())
 AND ootd_private.story_source_current(s,false) AND ((s.media_kind='photo' AND (EXISTS(SELECT 1 FROM storage.objects o WHERE o.bucket_id='ootd-instagram-editorial' AND o.name=s.queue_id::text||'.jpg')
 OR EXISTS(SELECT 1 FROM public.ootd_social_queue q WHERE q.id=s.queue_id AND q.platform='facebook_text')))
 OR (s.media_kind='video' AND EXISTS(SELECT 1 FROM storage.objects o WHERE o.bucket_id='ootd-social-media' AND o.name=s.source_video_path)))
 ORDER BY s.slot LIMIT 1 FOR UPDATE SKIP LOCKED;
 IF NOT FOUND THEN RETURN NULL;END IF;
 t:=gen_random_uuid();
 UPDATE public.ootd_story_jobs SET render_lease=t,render_until=now()+interval '10 minutes',render_attempts=render_attempts+1,updated_at=now() WHERE queue_id=j.queue_id;
 RETURN jsonb_build_object('id',j.queue_id,'lease',t,'source',case when j.media_kind='video' then j.source_video_path else j.queue_id::text||'.jpg' end,'kind',case when exists(select 1 from public.ootd_social_queue q where q.id=j.queue_id and q.platform='facebook_text') then 'text' else j.media_kind end,
 'caption',(select q.caption from public.ootd_social_queue q where q.id=j.queue_id and q.platform='facebook_text'));
END $function$;
create or replace function public.ootd_story_record_provider_receipt(run_ticket uuid, post_id text)
returns boolean language plpgsql security invoker set search_path='' as $receipt$
begin
 if post_id is null or post_id !~ '^[0-9_]{1,100}$' then return false;end if;
 update public.ootd_story_jobs j set provider_post_id=post_id,updated_at=now()
 where ticket=run_ticket and state='sending' and provider_post_id is null
 and exists(select 1 from public.ootd_social_queue q where q.id=j.queue_id and q.platform in ('facebook_feed','facebook_reels','facebook_text'));
 return found;
end $receipt$;
revoke all on function public.ootd_story_record_provider_receipt(uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.ootd_story_record_provider_receipt(uuid,text) to service_role;

CREATE OR REPLACE FUNCTION public.ootd_story_publish_finish(run_ticket uuid,outcome text,meta_id text DEFAULT NULL,reason text DEFAULT NULL) RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $finish$
BEGIN
 IF (reason IS NOT NULL AND reason!~'^[a-z0-9_]{1,80}$') OR (outcome='published' AND (meta_id IS NULL OR meta_id!~'^[0-9_]{1,100}$')) OR (outcome<>'published' AND meta_id IS NOT NULL) THEN RETURN false;END IF;
 UPDATE public.ootd_story_jobs SET state=CASE WHEN outcome='retry' AND attempts<3 THEN 'ready' WHEN outcome='retry' THEN 'failed' ELSE outcome END,
 remote_id=meta_id,published_at=CASE WHEN outcome='published' THEN now() ELSE NULL END,error_code=reason,updated_at=now(),dispatched_at=CASE WHEN outcome='retry' THEN NULL ELSE dispatched_at END,ticket=CASE WHEN outcome='retry' THEN NULL ELSE ticket END
 WHERE ticket=run_ticket AND (outcome<>'published' OR
 (EXISTS(SELECT 1 FROM public.ootd_social_queue q WHERE q.id=ootd_story_jobs.queue_id AND q.platform IN ('facebook_feed','facebook_reels','facebook_text')) AND provider_post_id=meta_id)
 OR (EXISTS(SELECT 1 FROM public.ootd_social_queue q WHERE q.id=ootd_story_jobs.queue_id AND q.platform IN ('instagram_feed','instagram_reels')) AND meta_id~'^[0-9]{1,100}$'))
 AND ((state='preparing' AND outcome IN ('retry','failed')) OR (state='sending' AND outcome IN ('published','uncertain')));
 RETURN FOUND;
END $finish$;

