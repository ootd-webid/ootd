-- Read-only owner/operator preflight. No DDL, DML, URLs, identifiers or secrets
-- in the output. Requires existing access to storage metadata and private refs.
-- Run before a future bounded migration; never treat a candidate as permission
-- to overwrite an object. Remote Drive identity/checksum and fresh leases must
-- be verified again immediately before any actual change.
with heavy as (
 select id,name,(metadata->>'size')::bigint as bytes
 from storage.objects
 where bucket_id='product-videos' and metadata->>'size' ~ '^[0-9]+$'
   and (metadata->>'size')::bigint>5242880
), retained as (
 select distinct path from ootd_private.social_media_refs(true) where bucket='product-videos'
), candidates as (
 select h.*,case
 when h.name !~ '^[a-f0-9-]{36}/[a-f0-9-]{36}\.(mp4|webm)$' then 'invalid_path'
 when not exists(
  select 1 from public.products p where p.deleted_at is null
    and p.id::text=split_part(h.name,'/',1)
    and h.name=any(coalesce(nullif(p.video_paths,'{}'),array[p.video_path]))
 ) then 'not_current_product'
 when exists(select 1 from retained r where r.path=h.name) then 'retained_schedule'
 when exists(
  select 1 from public.ootd_social_media_jobs j
  join public.ootd_story_jobs s on s.source_video_path=j.output_path
  where j.source_bucket='product-videos' and j.source_path=h.name
   and s.state in ('rendering','ready','sending','submitted','uncertain','retry')
 ) then 'retained_story'
 when exists(
  select 1 from public.ootd_social_media_jobs j
  where j.source_bucket='product-videos' and j.source_path=h.name
    and j.state='working' and j.lease_until>now()
 ) then 'active_media_lease'
 when exists(
  select 1 from public.ootd_drive_queue q
  where q.product_id::text=split_part(h.name,'/',1)
    and (q.revision is distinct from q.synced_revision or q.lease_until>now())
 ) then 'archive_sync_pending'
 when not exists(
  select 1 from public.ootd_drive_objects d
  where d.archive_key='asset:'||split_part(h.name,'/',1)||':video:'||
    regexp_replace(split_part(h.name,'/',2),'\.(mp4|webm)$','')
   and d.product_id::text=split_part(h.name,'/',1)
   and d.quality='original' and d.source_bucket='ootd-media-masters'
   and d.source_path=regexp_replace(h.name,'\.(mp4|webm)$','-video-master')
   and d.source_object_id is not null and d.verified_at is not null
   and d.sha256~'^[a-f0-9]{64}$' and d.mime='video/mp4' and d.bytes>0
   and d.drive_id is not null
 ) then 'original_ledger_unconfirmed'
 else 'remote_verification_candidate' end as disposition
 from heavy h
)
select disposition,count(*) as videos,round(sum(bytes)/1048576.0,2) as mib,
 round(sum(bytes-5242880)/1048576.0,2) as reduction_if_replaced_at_5_mib
from candidates group by disposition order by disposition;
