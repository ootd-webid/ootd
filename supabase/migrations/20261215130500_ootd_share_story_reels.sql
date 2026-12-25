-- Deploy the backwards-compatible Story signer before applying this migration.
-- A shared path equals the resolved private Reel. It is never an arbitrary bucket.
create or replace function ootd_private.reel_available(j public.ootd_story_jobs)
returns boolean language sql stable set search_path='' as $$
 select exists(
  select from public.ootd_social_queue q
  join storage.objects o on o.bucket_id='ootd-social-media' and o.name=j.source_video_path
  where j.media_kind='video' and q.id=j.queue_id and q.revision=j.draft_revision
   and q.slot=j.slot and q.platform in ('instagram_reels','facebook_reels')
   and q.content_kind='reels' and cardinality(q.media_paths)=1
   and j.source_video_path=public.ootd_social_media_resolve('product-videos',q.media_paths[1],'reels')
   and o.metadata->>'mimetype'='video/mp4' and o.metadata->>'eTag' ~ '^"?[a-f0-9]{32}"?$'
   and case when o.metadata->>'size' ~ '^[0-9]{1,8}$'
            then (o.metadata->>'size')::int between 1 and 12582912 else false end
 );
$$;
revoke all on function ootd_private.reel_available(public.ootd_story_jobs) from public,anon,authenticated;
grant execute on function ootd_private.reel_available(public.ootd_story_jobs) to service_role;

-- Only switch future untouched jobs. For existing copies require identical size and ETag.
-- The existing retired_social_files gate keeps the shared source while the Story is live.
create or replace function ootd_private.share_future_reels()
returns void language sql set search_path='' as $$
 update public.ootd_story_jobs s set asset_path=s.source_video_path,state='ready',
  render_lease=null,render_until=null,updated_at=now()
 where s.media_kind='video' and s.slot>now() and s.attempts=0
  and s.ticket is null and s.dispatched_at is null and s.container_id is null
  and s.provider_post_id is null and s.remote_id is null and s.published_at is null
  and s.asset_path is distinct from s.source_video_path
  and (s.render_until is null or s.render_until<now())
  and ((s.state='rendering' and s.asset_path is null) or
       (s.state='ready' and ootd_private.story_asset_matches_source(s)))
  and ootd_private.story_source_current(s,false) and ootd_private.reel_available(s);
$$;
revoke all on function ootd_private.share_future_reels() from public,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION ootd_private.story_asset_matches_source(j ootd_story_jobs)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select case when j.media_kind='video' and j.asset_path=j.source_video_path
 then ootd_private.reel_available(j) else exists(
  select 1 from public.ootd_social_queue q
  join storage.objects source on source.bucket_id = case when j.media_kind='video' then 'ootd-social-media' else 'ootd-instagram-editorial' end
   and source.name = case when j.media_kind='video' then j.source_video_path else q.media_paths[1] end
  join storage.objects story on story.bucket_id='ootd-story-media' and story.name=j.asset_path
  where q.id=j.queue_id and q.content_kind in ('reels','photo')
   and source.metadata->>'eTag' ~ '^"?[a-f0-9]{32}"?$'
   and source.metadata->>'eTag'=story.metadata->>'eTag'
   and source.metadata->>'size'=story.metadata->>'size'
 ) end;
$function$;

-- Preserve the installed scheduling and owner gates. Abort on an incompatible schema.
do $patch$
declare f regprocedure; src text; changed text;
begin
 foreach f in array array[
  'public.ootd_story_tick()'::regprocedure,
  'public.ootd_story_publish_claim(uuid)'::regprocedure,
  'public.ootd_draft_refresh_apply(uuid)'::regprocedure,
  'ootd_private.studio_slot_receipts(timestamptz,timestamptz)'::regprocedure
 ] loop
  src:=pg_get_functiondef(f);
  changed:=replace(src,$old$o.bucket_id='ootd-story-media'$old$,
    $new$o.bucket_id=case when s.media_kind='video' and s.asset_path=s.source_video_path then 'ootd-social-media' else 'ootd-story-media' end$new$);
  if changed=src then raise exception 'Unexpected Story storage predicate in %',f;end if;
  if f='public.ootd_story_tick()'::regprocedure then
   src:=changed;
   changed:=replace(src,'SELECT s.* INTO j FROM public.ootd_story_jobs s WHERE state=''ready''',
    'PERFORM ootd_private.share_future_reels();
 SELECT s.* INTO j FROM public.ootd_story_jobs s WHERE state=''ready''');
  elsif f='public.ootd_story_publish_claim(uuid)'::regprocedure then
   src:=changed;
   changed:=replace(src,$old$'asset_path',j.asset_path,$old$,
    $new$'asset_path',j.asset_path,'shared_reel',case when j.media_kind='video' and j.asset_path=j.source_video_path then j.source_video_path end,$new$);
  end if;
  if changed=src then raise exception 'Unexpected Story dispatch in %',f;end if;
  execute changed;
 end loop;
end $patch$;

select ootd_private.share_future_reels();
