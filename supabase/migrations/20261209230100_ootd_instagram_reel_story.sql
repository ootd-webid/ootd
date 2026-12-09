-- Independent video Story artwork, not a native reshare or grid modification.
-- Deploy the updated Edge workers first. Keep story_control disabled until verified.
alter table public.ootd_story_jobs add column media_kind text not null default 'photo' check(media_kind in ('photo','video')),
 add column source_video_path text,
 add column container_id text check(container_id is null or container_id~'^[0-9]{1,100}$');
alter table public.ootd_story_jobs drop constraint ootd_story_jobs_asset_path_check;
alter table public.ootd_story_jobs add constraint ootd_story_jobs_asset_path_check check(asset_path is null or
 (media_kind='photo' and asset_path~'^[a-f0-9-]{36}/[a-f0-9-]{36}\.jpg$') or
 (media_kind='video' and asset_path~'^[a-f0-9-]{36}/[a-f0-9-]{36}\.mp4$'));
alter table public.ootd_story_jobs add constraint ootd_story_source_video_check check(
 (media_kind='photo' and source_video_path is null) or (media_kind='video' and source_video_path is not null and source_video_path~'^[a-f0-9-]{36}/[a-f0-9-]{36}\.mp4$'));
update storage.buckets set file_size_limit=12582912,allowed_mime_types=array['image/jpeg','video/mp4'] where id='ootd-story-media' and not public;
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
 IF NOT EXISTS(SELECT 1 FROM public.ootd_story_control WHERE id AND enabled) THEN RETURN NULL;END IF;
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
 AND ootd_private.story_source_current(s,false) AND ((s.media_kind='photo' AND EXISTS(SELECT 1 FROM storage.objects o WHERE o.bucket_id='ootd-instagram-editorial' AND o.name=s.queue_id::text||'.jpg'))
 OR (s.media_kind='video' AND EXISTS(SELECT 1 FROM storage.objects o WHERE o.bucket_id='ootd-social-media' AND o.name=s.source_video_path)))
 ORDER BY s.slot LIMIT 1 FOR UPDATE SKIP LOCKED;
 IF NOT FOUND THEN RETURN NULL;END IF;
 t:=gen_random_uuid();
 UPDATE public.ootd_story_jobs SET render_lease=t,render_until=now()+interval '10 minutes',render_attempts=render_attempts+1,updated_at=now() WHERE queue_id=j.queue_id;
 RETURN jsonb_build_object('id',j.queue_id,'lease',t,'source',case when j.media_kind='video' then j.source_video_path else j.queue_id::text||'.jpg' end,'kind',j.media_kind);
END $function$;

CREATE OR REPLACE FUNCTION public.ootd_story_render_finish(target uuid, claim uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE path text;
BEGIN
 SELECT target::text||'/'||claim::text||case when media_kind='video' then '.mp4' else '.jpg' end INTO path FROM public.ootd_story_jobs WHERE queue_id=target;
 UPDATE public.ootd_story_jobs j SET state='ready',asset_path=path,render_until=NULL,updated_at=now()
 WHERE j.queue_id=target AND j.render_lease=claim AND j.render_until>now() AND j.state='rendering' AND ootd_private.story_source_current(j,false)
 AND EXISTS(SELECT 1 FROM storage.objects o WHERE o.bucket_id='ootd-story-media' AND o.name=path);
 RETURN FOUND;
END $function$;

CREATE OR REPLACE FUNCTION public.ootd_story_publish_claim(run_ticket uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE j public.ootd_story_jobs%rowtype;
BEGIN
 UPDATE public.ootd_story_jobs s SET state='preparing',attempts=attempts+1,updated_at=now()
 WHERE ticket=run_ticket AND state='ready' AND attempts<3 AND dispatched_at>now()-interval '3 minutes'
 AND ootd_private.story_source_current(s,true) AND EXISTS(SELECT 1 FROM storage.objects o WHERE o.bucket_id='ootd-story-media' AND o.name=s.asset_path) RETURNING * INTO j;
 IF NOT FOUND THEN RETURN NULL;END IF;
 RETURN jsonb_build_object('id',j.queue_id,'asset_path',j.asset_path,'kind',j.media_kind,'container_id',j.container_id);
END $function$;

CREATE OR REPLACE FUNCTION public.ootd_story_cleanup_paths()
 RETURNS text[]
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 SELECT coalesce(array_agg(name),'{}'::text[]) FROM (
 SELECT o.name FROM storage.objects o WHERE o.bucket_id='ootd-story-media' AND o.updated_at<now()-interval '7 days'
 AND o.name~'^[a-f0-9-]{36}/[a-f0-9-]{36}\.(jpg|mp4)$'
 AND NOT EXISTS(SELECT 1 FROM public.ootd_story_jobs j WHERE j.asset_path=o.name AND j.state IN ('rendering','ready','preparing','sending'))
 ORDER BY o.updated_at,o.name LIMIT 100
 ) eligible
$function$;

create function public.ootd_story_save_container(run_ticket uuid, provider_container text)
returns boolean language plpgsql security invoker set search_path='' as $story$
begin
 if provider_container is null or provider_container !~ '^[0-9]{1,100}$' then return false;end if;
 update public.ootd_story_jobs s set container_id=provider_container,updated_at=now()
 where s.ticket=run_ticket and s.state='preparing' and s.container_id is null
 and ootd_private.story_source_current(s,true);
 return found;
end $story$;
revoke all on function public.ootd_story_save_container(uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.ootd_story_save_container(uuid,text) to service_role;
