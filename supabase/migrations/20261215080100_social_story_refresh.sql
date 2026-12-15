create or replace function ootd_private.retired_social_files()
returns table(id uuid,bucket_id text,name text,updated_at timestamptz,bytes bigint)
language sql stable set search_path='' as $$
 with retained as (select distinct bucket,path,purpose from ootd_private.social_media_refs(true)),
 candidates as (
  select o.id,o.bucket_id,o.name,o.updated_at,(o.metadata->>'size')::bigint as bytes
  from storage.objects o
  left join public.ootd_social_media_jobs j on j.output_path=o.name
  where o.bucket_id='ootd-social-media'
  and o.name~'^[a-f0-9-]{36}/[a-f0-9-]{36}[.](mp4|jpg)$'
  and (
   (j.id is not null and j.state='ready' and j.updated_at<now()-interval '1 hour'
    and not exists(select 1 from retained r where r.bucket=j.source_bucket and r.path=j.source_path and r.purpose=j.purpose))
   or (j.id is null and o.updated_at<now()-interval '24 hours'
    and not exists(select 1 from public.ootd_social_media_jobs active
      where active.id::text=split_part(o.name,'/',1) and active.state='working'))
  )
  and not exists(select 1 from public.ootd_social_publications pub
    where ('/storage/v1/object/sign/ootd-social-media/'||o.name)=any(string_to_array(pub.instagram_container_asset,','))
    and (pub.state in ('queued','preparing','retry','sending','submitted','uncertain')
      or (pub.state='published' and coalesce(pub.published_at,pub.updated_at)>now()-interval '1 hour')
      or (pub.state='failed' and pub.updated_at>now()-interval '24 hours')))

  and not exists(select 1 from public.ootd_story_jobs sj where sj.source_video_path=o.name
    and sj.state not in ('published','cancelled','failed'))
 )
 select * from candidates
 union all
 select o.id,o.bucket_id,o.name,o.updated_at,(o.metadata->>'size')::bigint
 from storage.objects o
 where o.bucket_id='ootd-story-media' and o.name~'^[a-f0-9-]{36}/[a-f0-9-]{36}[.](mp4|jpg)$'
 and o.updated_at<now()-interval '1 hour'
 and (exists(select 1 from public.ootd_story_jobs s where s.asset_path=o.name and s.state='published')
      or o.updated_at<now()-interval '7 days')
 and not exists(select 1 from public.ootd_story_jobs s where s.asset_path=o.name and not coalesce(
   (s.state='published' and s.remote_id is not null and s.published_at<now()-interval '1 hour'
    and s.updated_at<now()-interval '1 hour' and (s.render_until is null or s.render_until<now()))
   or (s.state='cancelled' and s.updated_at<now()-interval '7 days'),false))
 union all
 select o.id,o.bucket_id,o.name,o.updated_at,(o.metadata->>'size')::bigint
 from storage.objects o
 where o.bucket_id='ootd-instagram-editorial' and o.name~'^[a-f0-9-]{36}(/[a-f0-9-]{36})?[.]jpg$'
 and exists(select 1 from public.ootd_social_queue q join public.ootd_social_publications p on p.queue_id=q.id
   where q.editorial and o.name=any(q.media_paths) and p.state='published' and p.published_at<now()-interval '1 hour')
 and not exists(select 1 from public.ootd_social_queue q left join public.ootd_social_publications p on p.queue_id=q.id
   where o.name=any(q.media_paths) and (p.state is distinct from 'published' or p.published_at is null or p.published_at>=now()-interval '1 hour'))
 and not exists(select 1 from public.ootd_story_jobs s join public.ootd_social_queue q on q.id=s.queue_id
   where o.name=any(q.media_paths) and s.state not in ('published','cancelled'))
$$;


-- An unpublished Story may already have been copied from an earlier rendition.
-- Bind it to the new output only after that upload has committed successfully.
CREATE OR REPLACE FUNCTION public.ootd_social_media_finish(job uuid, claim uuid, code text DEFAULT NULL::text, output_bytes bigint DEFAULT NULL::bigint)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare j public.ootd_social_media_jobs%rowtype; destination text;
begin
 select * into j from public.ootd_social_media_jobs where id=job and lease=claim and state='working' and lease_until>now() for update;
 if not found then return false;end if;
 if code is not null then
  if code!~'^[a-z0-9_]{1,80}$' then return false;end if;
  update public.ootd_social_media_jobs set state=case when code in ('duration_invalid','source_invalid','media_limit','unsupported_source') or attempt>=3 then 'failed' else 'queued' end,error_code=code,lease=null,lease_until=null,updated_at=now() where id=job;return true;
 end if;
 destination:=j.id::text||'/'||claim::text||case when j.purpose in ('reels','threads_video') then '.mp4' else '.jpg' end;
 if output_bytes is null or output_bytes<=0 or output_bytes>12582912 or not exists(select 1 from storage.objects o where o.id=j.source_object and o.updated_at=j.source_version and o.bucket_id=j.source_bucket and o.name=j.source_path) or not exists(select 1 from storage.objects o where o.bucket_id='ootd-social-media' and o.name=destination and o.metadata->>'size'=output_bytes::text) then return false;end if;
 update public.ootd_social_media_jobs set state='ready',bytes=output_bytes,output_path=destination,error_code=null,lease=null,lease_until=null,updated_at=now() where id=job;
 if j.purpose='reels' then
  update public.ootd_story_jobs s set source_video_path=destination, state='rendering',
    asset_path=null,render_lease=null,render_until=null,render_attempts=0,updated_at=now()
  from public.ootd_social_queue q
  where q.id=s.queue_id and q.revision=s.draft_revision and q.slot=s.slot
    and q.state='draft' and q.archived_at is null and q.slot>now()
    and q.content_kind='reels' and q.media_paths[1]=j.source_path
    and s.media_kind='video' and s.source_video_path<>destination
    and s.state in ('rendering','ready') and s.attempts=0 and s.ticket is null
    and s.remote_id is null and s.container_id is null and s.provider_post_id is null
    and (s.state='ready' or s.render_until is null or s.render_until<now());
 end if;
 return true;
end $function$
;