create or replace function public.ootd_media_recovery_needed()
returns boolean language sql stable security definer set search_path='' as $$
 select exists (
   select 1 from ootd_private.social_media_refs(false) r
   where r.slot between now() - interval '15 minutes' and now() + interval '12 hours'
   and public.ootd_social_media_resolve(r.bucket,r.path,r.purpose) is null
 ) or exists (
   select 1 from public.ootd_story_jobs
   where state='rendering' and slot between now()-interval '12 hours' and now()+interval '12 hours'
     and (render_until is null or render_until<now()) and render_attempts<5
 ) or exists (
   select 1 from public.ootd_social_queue q
   where q.editorial and q.content_kind='photo' and q.state='draft' and q.archived_at is null
     and q.slot between now() and now()+interval '12 hours'
     and not exists(select 1 from storage.objects o where o.bucket_id='ootd-instagram-editorial' and o.name=q.media_paths[1])
 ) or exists (
   select 1 from public.ootd_journal_audio_jobs j join public.ootd_journal_articles a on a.id=j.article_id
   where a.narration_revision=j.article_revision and a.status<>'archived' and j.attempts<2
     and (j.state='queued' or (j.state='working' and j.lease_until<now()))
 ) or exists (
   select 1 from public.ootd_draft_refresh_jobs where state='candidate' and slot>now()+interval '6 hours'
     and media_attempts<2 and (media_state='queued' or (media_state='working' and media_until<now()))
 ) or (
   (select coalesce(sum((metadata->>'size')::bigint),0) from storage.objects)>800000000
   and exists(select 1 from ootd_private.retired_social_files())
 );
$$;
revoke all on function public.ootd_media_recovery_needed() from public,anon,authenticated;
grant execute on function public.ootd_media_recovery_needed() to service_role;