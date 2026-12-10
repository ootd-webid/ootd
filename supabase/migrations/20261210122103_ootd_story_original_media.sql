create or replace function ootd_private.story_asset_matches_source(j public.ootd_story_jobs)
returns boolean language sql stable set search_path = '' as $$
 select exists(
  select 1 from public.ootd_social_queue q
  join storage.objects source on source.bucket_id = case when j.media_kind='video' then 'ootd-social-media' else 'ootd-instagram-editorial' end
   and source.name = case when j.media_kind='video' then j.source_video_path else q.media_paths[1] end
  join storage.objects story on story.bucket_id='ootd-story-media' and story.name=j.asset_path
  where q.id=j.queue_id and q.content_kind in ('reels','photo')
   and source.metadata->>'eTag' ~ '^"?[a-f0-9]{32}"?$'
   and source.metadata->>'eTag'=story.metadata->>'eTag'
   and source.metadata->>'size'=story.metadata->>'size'
 );
$$;
revoke all on function ootd_private.story_asset_matches_source(public.ootd_story_jobs) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION ootd_private.story_source_current(j ootd_story_jobs, confirmed boolean)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 SELECT (NOT confirmed OR ootd_private.story_asset_matches_source(j)) AND (
 (j.media_kind='photo' AND EXISTS(SELECT 1 FROM public.ootd_story_control c JOIN public.ootd_social_queue q ON q.id=j.queue_id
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
 AND ((j.media_kind='photo' AND q.platform='facebook_feed' AND q.content_kind='photo' AND q.editorial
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
 UPDATE public.ootd_story_jobs s SET state='rendering',asset_path=NULL,render_lease=NULL,render_until=NULL,
  ticket=NULL,dispatched_at=NULL,container_id=NULL,attempts=0,render_attempts=0,updated_at=now()
 WHERE state='ready' AND ootd_private.story_source_current(s,false) AND NOT ootd_private.story_asset_matches_source(s);
 SELECT s.* INTO j FROM public.ootd_story_jobs s WHERE state='ready' AND attempts<3 AND (dispatched_at IS NULL OR dispatched_at<now()-interval '3 minutes')
 AND ootd_private.story_source_current(s,true) AND EXISTS(SELECT 1 FROM storage.objects o WHERE o.bucket_id='ootd-story-media' AND o.name=s.asset_path)
 ORDER BY s.slot LIMIT 1 FOR UPDATE SKIP LOCKED;
 IF NOT FOUND THEN RETURN NULL;END IF;
 UPDATE public.ootd_story_jobs SET ticket=gen_random_uuid(),dispatched_at=now(),updated_at=now() WHERE queue_id=j.queue_id RETURNING * INTO j;
 SELECT net.http_post(url:='https://iwpnvfoyjxhgaiegnaza.supabase.co/functions/v1/ootd-social',
 headers:=jsonb_build_object('Content-Type','application/json','x-ootd-story-ticket',j.ticket::text),body:='{"action":"publish_story"}'::jsonb,timeout_milliseconds:=90000) INTO req;
 RETURN req;
END $function$;

CREATE OR REPLACE FUNCTION public.ootd_refresh_media_finish(target_job uuid, claim uuid, code text DEFAULT NULL::text, seconds integer DEFAULT NULL::integer, size_bytes integer DEFAULT NULL::integer, tts_model text DEFAULT NULL::text, tts_voice text DEFAULT NULL::text)
 RETURNS boolean
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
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
  if photo then
   ep:=j.target::text||'/'||claim::text||'.jpg';
   if not exists(select 1 from storage.objects where bucket_id='ootd-instagram-editorial' and name=ep) then return false;end if;
  end if;
 elsif j.kind='journal' then
  ap:=target_job::text||'/'||claim::text||'.mp3';
  if seconds is null or seconds not between 1 and 900 or size_bytes is null or size_bytes not between 128 and 8000000 or tts_model is null or tts_voice is null or not exists(select 1 from storage.objects where bucket_id='ootd-journal-audio' and name=ap) then return false;end if;
 else return false;end if;
 update public.ootd_draft_refresh_jobs set media_state='ready',media_lease=null,media_until=null,editorial_path=ep,story_path=sp,audio_path=ap,audio_seconds=seconds,audio_bytes=size_bytes,audio_model=tts_model,audio_voice=tts_voice,reason=null where id=target_job;
 return true;
end $function$;

CREATE OR REPLACE FUNCTION public.ootd_refresh_media_apply(target_job uuid)
 RETURNS text
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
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
  select * into s from public.ootd_story_jobs where queue_id=q.id and q.content_kind='photo' for update;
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
  if q.content_kind='photo' and (j.editorial_path is null or not exists(select 1 from storage.objects where bucket_id='ootd-instagram-editorial' and name=j.editorial_path)) then return 'media_missing';end if;
  update public.ootd_social_queue set caption=j.output->>'caption',media_paths=case when q.content_kind='photo' then array[j.editorial_path] else '{}'::text[] end where id=q.id returning revision into new_rev;
  update public.ootd_instagram_editorial_jobs set provider=j.provider where queue_id=q.id;
  update public.ootd_facebook_editorial_jobs set provider=j.provider where queue_id=q.id;
  update public.ootd_draft_refresh_jobs set state='applied',reason=null,finished_at=now() where id=j.id;
  if s.queue_id is not null then
   update public.ootd_story_jobs set draft_revision=new_rev,asset_path=null,state='rendering',render_attempts=0,render_lease=null,render_until=null,error_code=null,updated_at=now() where queue_id=q.id returning * into s;
   if not ootd_private.story_source_current(s,false) then raise exception 'refresh_story_revision_invalid';end if;
  end if;
 else
  if j.audio_path is null or not exists(select 1 from storage.objects where bucket_id='ootd-journal-audio' and name=j.audio_path) then return 'media_missing';end if;
  if exists(select 1 from public.ootd_journal_articles other where other.id<>a.id and lower(other.title)=lower(j.output->>'title')) then return 'duplicate_title';end if;
  -- Preserve article ID, slug, product set and slot. The existing article trigger
  -- creates the next audio revision; attach the independently verified audio.
  update public.ootd_journal_articles set title=j.output->>'title',excerpt=j.output->>'excerpt',body=j.output->>'body',topic=j.output->>'topic',product_ids=case when j.engine_version='2.1' then array(select v::uuid from jsonb_array_elements_text(j.output->'product_ids') v) else a.product_ids end where id=a.id returning revision,narration_revision into new_rev,new_audio_rev;
  if new_audio_rev<>a.narration_revision+1 then raise exception 'refresh_audio_revision_invalid';end if;
  update public.ootd_journal_audio_jobs set state='ready',storage_path=j.audio_path,duration_seconds=j.audio_seconds,bytes=j.audio_bytes,model=j.audio_model,voice=j.audio_voice,lease=null,lease_until=null,error_code=null
  where article_id=a.id and article_revision=new_audio_rev and state='queued';
  if not found then raise exception 'refresh_audio_receipt_missing';end if;
  update public.ootd_journal_jobs set article_revision=new_rev,provider=j.provider,error_code=null where day=p.day;
  update public.ootd_draft_refresh_jobs set state='applied',reason=null,finished_at=now() where id=j.id;
 end if;
 return 'applied';
end $function$;
-- Invalidate unsubmitted legacy art and its outstanding render/upload leases.
update public.ootd_story_jobs as j
set state=case when q.content_kind='text' then 'cancelled' else 'rendering' end,
    error_code=case when q.content_kind='text' then 'story_text_only' else null end,
    asset_path=null, render_lease=null, render_until=null, render_attempts=0,
    ticket=null, dispatched_at=null, container_id=null, attempts=0, updated_at=now()
from public.ootd_social_queue as q
where q.id=j.queue_id and j.state in ('rendering','ready','preparing')
  and (q.content_kind='text' or not ootd_private.story_asset_matches_source(j));
