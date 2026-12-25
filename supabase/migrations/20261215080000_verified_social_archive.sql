-- Stage only the next 72 hours plus active deliveries and short retry holds.
CREATE OR REPLACE FUNCTION ootd_private.social_media_refs(retain boolean)
 RETURNS TABLE(bucket text, path text, purpose text, slot timestamp with time zone)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select distinct case when q.content_kind='reels' then 'product-videos' else 'fashion-images' end,
 x.path,
 case when q.content_kind='reels' then 'reels' else 'feed' end,q.slot
 from public.ootd_social_queue q
 join public.products p on p.id=q.product_id
 left join public.ootd_social_publications pub on pub.queue_id=q.id
 cross join lateral unnest(q.media_paths) x(path)
 left join public.product_images i on i.product_id=q.product_id and i.url=x.path
 cross join lateral (select public.ootd_cover_social_media(q.product_id,q.content_kind) as paths) v
 where q.content_kind in ('reels','photo','multi','stories')
 and (
  (q.state='draft' and q.archived_at is null and p.status='active' and p.deleted_at is null
   and q.slot>=now()-interval '15 minutes' and q.slot<now()+interval '72 hours'
   and (pub.state is null or pub.state in ('queued','preparing','retry','sending','submitted')))
  or pub.state in ('queued','preparing','retry','sending','submitted','uncertain')
  or (retain and (
   (pub.state='published' and coalesce(pub.published_at,pub.updated_at)>now()-interval '1 hour')
   or (pub.state='failed' and pub.updated_at>now()-interval '24 hours')
   or (pub.state is null and q.state='draft' and q.archived_at is null and q.slot<now() and q.slot>now()-interval '24 hours')
  ))
 )
 and (
  (q.content_kind='reels' and x.path=any(coalesce(nullif(p.video_paths,'{}'),case when p.video_path is null then '{}'::text[] else array[p.video_path] end)))
  or (q.content_kind in ('photo','multi') and i.alt like 'Visual AI: Lookbook · %' and x.path like '%-1080.webp')
  or (q.content_kind='stories' and (i.url is not null or x.path=any(v.paths)))
  or (retain and pub.state in ('queued','preparing','retry','sending','submitted','uncertain','published','failed'))
 )
 union
 select distinct 'fashion-images'::text,
 x.path,
 'feed'::text,q.slot
 from public.ootd_threads_queue q
 join public.products p on p.id=q.product_id and p.status='active' and p.deleted_at is null and p.affiliate_url=q.affiliate_url
 cross join lateral unnest(q.media_paths) x(path)
 left join public.product_images i on i.product_id=q.product_id and i.url=x.path
 where q.content_kind='photo'
 and ((q.state in ('generating','queued','preparing') and q.slot>=now()-interval '15 minutes' and q.slot<now()+interval '72 hours')
 or (q.state='failed' and q.error_code='social_rendition_pending' and q.remote_id is null and q.slot>now()-interval '24 hours')
 or (retain and (q.state in ('sending','uncertain') or (q.state='published' and q.updated_at>now()-interval '1 hour'))))
 and ((i.alt like 'Visual AI: Lookbook · %' and x.path like '%-1080.webp') or (retain and q.state in ('sending','uncertain','published')))


 union
 select distinct 'product-videos'::text,x.path,q.video_rendition_profile,q.slot
 from public.ootd_threads_queue q
 join public.products p on p.id=q.product_id
 cross join lateral unnest(q.media_paths) x(path)
 where q.content_kind='reels' and (
  (p.status='active' and p.deleted_at is null and p.affiliate_url=q.affiliate_url
   and x.path=any(coalesce(nullif(p.video_paths,'{}'),case when p.video_path is null then '{}'::text[] else array[p.video_path] end))
   and ((q.state in ('generating','queued','preparing') and q.slot>=now()-interval '15 minutes' and q.slot<now()+interval '72 hours')
    or (q.state='failed' and q.error_code='social_rendition_pending' and q.remote_id is null and q.slot>now()-interval '24 hours')))
  or (retain and (q.state in ('sending','uncertain') or (q.state='published' and q.updated_at>now()-interval '1 hour')))
 )
 union
 -- Prepare a replacement for recent unresolved legacy videos without changing their publication state.
 select distinct 'product-videos'::text,x.path,'threads_video'::text,q.slot
 from public.ootd_threads_queue q join public.products p on p.id=q.product_id
 cross join lateral unnest(q.media_paths) x(path)
 where q.content_kind='reels' and q.video_rendition_profile='reels'
 and q.state in ('failed','uncertain') and q.updated_at>now()-interval '24 hours'
 and q.remote_id is null and p.status='active' and p.deleted_at is null
 and p.affiliate_url=q.affiliate_url
 and x.path=any(coalesce(nullif(p.video_paths,'{}'),case when p.video_path is null then '{}'::text[] else array[p.video_path] end))
$function$;

-- Draft repair needs a valid source, even before the scheduled rendition exists.
CREATE OR REPLACE FUNCTION ootd_private.lookbook_ready_photo(target uuid, channel text, excluded uuid)
 RETURNS text
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select i.url from public.product_images i
 join public.products p on p.id=i.product_id and p.status='active' and p.deleted_at is null
 join storage.objects source on source.bucket_id='fashion-images' and source.name=i.url


 where i.product_id=target and i.alt like 'Visual AI: Lookbook · %'
 and i.url=target::text||'/'||i.id::text||'-1080.webp'
 and i.position=0
 order by i.position,i.id
 limit 1
$function$
;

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
    and sj.state not in ('published','cancelled') and sj.asset_path is null)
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

create or replace function public.ootd_social_archive_batch(verified boolean default false)
returns table(id uuid,bucket_id text,name text,bytes bigint)
language sql stable security definer set search_path='' as $$
 select r.id,r.bucket_id,r.name,r.bytes from ootd_private.retired_social_files() r
 where (not verified or r.bucket_id<>'ootd-social-media') and verified=exists(
  select 1 from public.ootd_drive_objects d where d.archive_key='social:'||r.id::text
  and d.source_object_id=r.id and d.source_bucket=r.bucket_id and d.source_path=r.name
  and d.bytes=r.bytes and d.sha256~'^[a-f0-9]{64}$' and d.verified_at>=r.updated_at)
 order by r.updated_at,r.id limit 12
$$;
revoke all on function ootd_private.retired_social_files() from public,anon,authenticated;
revoke all on function public.ootd_social_archive_batch(boolean) from public,anon,authenticated;
grant execute on function public.ootd_social_archive_batch(boolean) to service_role;

CREATE OR REPLACE FUNCTION public.ootd_social_media_cleanup_claim()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare paths text[];
begin
 if not pg_try_advisory_xact_lock(704481122::bigint) then return '[]'::jsonb;end if;
 if not pg_try_advisory_xact_lock(20261203,92) then return '[]'::jsonb;end if;
 select coalesce(array_agg(candidate.name),'{}'::text[]) into paths from (
 select r.name from ootd_private.retired_social_files() r join public.ootd_drive_objects d on d.archive_key='social:'||r.id::text
 where r.bucket_id='ootd-social-media' and d.source_object_id=r.id and d.source_bucket=r.bucket_id
 and d.source_path=r.name and d.bytes=r.bytes and d.sha256~'^[a-f0-9]{64}$' and d.verified_at>=r.updated_at order by r.updated_at limit 100) candidate;
 update public.ootd_social_media_jobs set state='queued',attempt=0,output_path=null,bytes=null,error_code=null,lease=null,lease_until=null,updated_at=now()
 where output_path=any(paths) and state='ready';
 return to_jsonb(paths);
end $function$
;
