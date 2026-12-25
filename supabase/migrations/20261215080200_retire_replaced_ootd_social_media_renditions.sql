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
   or (j.id is null and o.updated_at<now()-interval '1 hour'
    and (o.updated_at<now()-interval '24 hours' or exists(
      select from public.ootd_social_media_jobs replacement
      join storage.objects current_file on current_file.bucket_id=o.bucket_id and current_file.name=replacement.output_path
      where replacement.id::text=split_part(o.name,'/',1) and replacement.state='ready' and replacement.output_path<>o.name))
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
      or o.updated_at<now()-interval '7 days'
      or (not exists(select from public.ootd_story_jobs ref where ref.asset_path=o.name)
          and not exists(select from public.ootd_story_jobs active
            where active.queue_id::text=split_part(o.name,'/',1) and (active.render_until>now()
              or active.state in ('preparing','sending','uncertain')))))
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


create or replace function public.ootd_social_archive_batch(verified boolean default false)
returns table(id uuid,bucket_id text,name text,bytes bigint)
language sql stable security definer set search_path='' as $$
 select r.id,r.bucket_id,r.name,r.bytes from ootd_private.retired_social_files() r
 where (not verified or r.bucket_id<>'ootd-social-media') and verified=exists(
  select 1 from public.ootd_drive_objects d where d.archive_key='social:'||r.id::text
  and d.source_object_id=r.id and d.source_bucket=r.bucket_id and d.source_path=r.name
  and d.bytes=r.bytes and d.sha256~'^[a-f0-9]{64}$' and d.verified_at>=r.updated_at)
 order by r.bytes desc,r.updated_at,r.id limit 12
$$;
