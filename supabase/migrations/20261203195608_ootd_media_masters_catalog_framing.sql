-- Invalidate portrait catalog cache without changing social variants or existing gallery entries.
create or replace function public.ootd_cover_enqueue_variant(target uuid,job uuid,variant text) returns uuid language plpgsql security invoker set search_path='' as $$
declare cached uuid;v timestamptz;
begin
 if variant not in ('catalog_cover','social_thumbnail_feed','social_thumbnail_vertical') or variant is null then raise exception 'invalid_purpose';end if;
 select updated_at into v from public.products where id=target and status='active' and deleted_at is null for update;
 if not found then raise exception 'product_unavailable';end if;
 select j.id into cached from public.ootd_cover_jobs j where j.product_id=target and (j.product_version=v or (variant='catalog_cover' and j.updated_at=v and exists(select 1 from public.product_images active where active.id=j.id and active.product_id=target and active.position=0))) and j.purpose=variant and j.pipeline_version=case when variant='catalog_cover' then 'catalog-square-v6' else 'purpose-v4' end and j.state='published' and j.fidelity='pass'
 and exists(select 1 from public.product_images i where i.id=j.source_id and i.product_id=target)
 and exists(select 1 from storage.objects o where o.bucket_id='fashion-images' and o.name=target::text||'/'||j.id::text||'-1080.webp') order by j.created_at desc limit 1;
 if cached is not null then return cached;end if;
 perform public.ootd_cover_enqueue(target,job);
 update public.ootd_cover_jobs set purpose=variant,pipeline_version=case when variant='catalog_cover' then 'catalog-square-v6' else 'purpose-v4' end,output_width=1080,output_height=case when variant='catalog_cover' then 1080 when variant='social_thumbnail_vertical' then 1920 else 1350 end where id=job;
 return job;
end $$;
revoke all on function public.ootd_cover_enqueue_variant(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.ootd_cover_enqueue_variant(uuid,uuid,text) to service_role;

create or replace function public.ootd_cover_apply(job uuid) returns text language plpgsql security invoker set search_path='' as $$
declare j public.ootd_cover_jobs%rowtype;p public.products%rowtype;
begin
 select * into j from public.ootd_cover_jobs where id=job;
 if not found then return 'not_found';end if;
 if j.purpose='catalog_cover' then
  if j.state='ready' and j.pipeline_version in ('catalog-square-v5','catalog-square-v6') and (j.output_width is distinct from 1080 or j.output_height is distinct from 1080) then return 'invalid_dimensions';end if;
  return public.ootd_cover_apply_catalog(job);
 end if;
 select * into p from public.products where id=j.product_id for update;
 select * into j from public.ootd_cover_jobs where id=job for update;
 if j.state='published' then return 'published';end if;
 if j.state<>'ready' or j.fidelity is distinct from 'pass' then return 'not_ready';end if;
 if p.id is null or p.updated_at is distinct from j.product_version or p.deleted_at is not null or p.status<>'active' then return 'stale';end if;
 if j.pipeline_version<>'purpose-v4' or j.output_width is distinct from 1080 or j.output_height is distinct from (case when j.purpose='social_thumbnail_vertical' then 1920 else 1350 end) then return 'invalid_dimensions';end if;
 if (select count(*) from storage.objects where bucket_id='fashion-images' and name in (j.product_id::text||'/'||j.id::text||'-1080.webp',j.product_id::text||'/'||j.id::text||'-360.webp'))<>2 then return 'missing_media';end if;
 update public.ootd_cover_jobs set state='published',updated_at=now() where id=j.id;
 return 'published';
end $$;
revoke all on function public.ootd_cover_apply(uuid) from public,anon,authenticated;
grant execute on function public.ootd_cover_apply(uuid) to service_role;


-- Exact original uploads are private and never referenced by public catalog URLs.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('ootd-media-masters','ootd-media-masters',false,26214400,array['image/jpeg','image/png','image/webp','video/mp4','video/webm'])
on conflict(id) do nothing;
create policy ootd_master_authenticated on storage.objects for all to authenticated
using(bucket_id='ootd-media-masters') with check(bucket_id='ootd-media-masters');
create policy ootd_master_ownership on storage.objects as restrictive for all to authenticated
using(case when bucket_id<>'ootd-media-masters' then true when name~*'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}-(photo|video)-master$' then public.ootd_can_edit_product(split_part(name,'/',1)::uuid) else false end)
with check(case when bucket_id<>'ootd-media-masters' then true when name~*'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}-(photo|video)-master$' then public.ootd_can_edit_product(split_part(name,'/',1)::uuid) else false end);
create policy ootd_master_no_anon on storage.objects as restrictive for all to anon using(bucket_id<>'ootd-media-masters') with check(bucket_id<>'ootd-media-masters');
