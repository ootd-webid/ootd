-- Recorded production migration, read-only selection and service-only permission.
grant execute on function ootd_private.social_media_refs(boolean) to service_role;
CREATE OR REPLACE FUNCTION public.ootd_legacy_video_stage_candidate(target_key text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 with candidates as (
 select d.archive_key,d.sha256,d.bytes as master_bytes,d.source_object_id as master_object_id,
 o.name as web_path,o.id as web_object_id,o.version as web_version,(o.metadata->>'size')::bigint as web_bytes,
 p.updated_at as product_revision
 from storage.objects o
 join public.products p on p.id::text=split_part(o.name,'/',1)
 join public.ootd_drive_objects d on d.archive_key='asset:'||p.id::text||':video:'||regexp_replace(split_part(o.name,'/',2),'\.mp4$','')
 where o.bucket_id='product-videos' and o.name ~ '^[a-f0-9-]{36}/[a-f0-9-]{36}\.mp4$'
 and o.metadata->>'mimetype'='video/mp4' and o.metadata->>'size' ~ '^[0-9]+$'
 and case when o.metadata->>'size' ~ '^[0-9]+$' then (o.metadata->>'size')::bigint between 5242881 and 26214400 else false end
 and o.version is not null and o.version<>'' and p.updated_at is not null
 and p.deleted_at is null and p.status='active' and o.name=any(coalesce(nullif(p.video_paths,'{}'),array[p.video_path]))
 and d.product_id=p.id and d.quality='original' and d.source_bucket='ootd-media-masters'
 and d.source_path=regexp_replace(o.name,'\.mp4$','-video-master') and d.source_object_id is not null
 and d.verified_at is not null and d.sha256~'^[a-f0-9]{64}$' and d.mime='video/mp4' and d.bytes between 16 and 26214400 and d.drive_id is not null
 and (target_key is null or d.archive_key=target_key)
 and not exists(select 1 from ootd_private.social_media_refs(true) r where r.bucket='product-videos' and r.path=o.name)
 and not exists(select 1 from public.ootd_social_queue q where q.state='draft' and q.archived_at is null and q.slot>=now() and o.name=any(q.media_paths))
 and not exists(select 1 from public.ootd_threads_queue q where q.state in ('generating','queued','preparing','sending','uncertain') and o.name=any(q.media_paths))
 and not exists(select 1 from public.ootd_social_media_jobs j join public.ootd_story_jobs s on s.source_video_path=j.output_path
 where j.source_bucket='product-videos' and j.source_path=o.name and s.state in ('rendering','ready','sending','submitted','uncertain','retry'))
 and not exists(select 1 from public.ootd_social_media_jobs j where j.source_bucket='product-videos' and j.source_path=o.name and j.state='working' and j.lease_until>now())
 and not exists(select 1 from public.ootd_drive_queue q where q.product_id=p.id and (q.revision is distinct from q.synced_revision or q.lease_until>now()))
 and (select coalesce(sum(case when m.metadata->>'size' ~ '^[0-9]+$' then (m.metadata->>'size')::numeric else 0 end),0) from storage.objects m) < 700000000
 and not exists(select 1 from storage.objects m where m.bucket_id='ootd-media-masters' and m.name like 'legacy-staging/%' and m.name not like 'legacy-staging/'||o.name||'/%')
 order by o.name limit 1
 ) select to_jsonb(c) from candidates c
$function$;
revoke all on function public.ootd_legacy_video_stage_candidate(text) from public,anon,authenticated;
grant execute on function public.ootd_legacy_video_stage_candidate(text) to service_role;
