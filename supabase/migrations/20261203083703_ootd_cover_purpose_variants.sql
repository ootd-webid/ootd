-- Existing jobs remain legacy; only newly queued jobs use purpose-v4.
alter table public.ootd_cover_jobs add column purpose text not null default 'catalog_cover' check(purpose in ('catalog_cover','social_thumbnail_feed','social_thumbnail_vertical')),
 add column pipeline_version text not null default 'legacy', add column output_width integer, add column output_height integer;
alter table public.ootd_cover_jobs alter column pipeline_version set default 'purpose-v4';
create index ootd_cover_variant_cache on public.ootd_cover_jobs(product_id,product_version,purpose,pipeline_version) where state='published';
create function public.ootd_cover_enqueue_variant(target uuid,job uuid,variant text) returns uuid language plpgsql security invoker set search_path='' as $$
declare cached uuid;v timestamptz;
begin
 if variant not in ('catalog_cover','social_thumbnail_feed','social_thumbnail_vertical') or variant is null then raise exception 'invalid_purpose';end if;
 select updated_at into v from public.products where id=target and status='active' and deleted_at is null for update;
 if not found then raise exception 'product_unavailable';end if;
 select j.id into cached from public.ootd_cover_jobs j where j.product_id=target and (j.product_version=v or (variant='catalog_cover' and j.updated_at=v and exists(select 1 from public.product_images active where active.id=j.id and active.product_id=target and active.position=0))) and j.purpose=variant and j.pipeline_version='purpose-v4' and j.state='published' and j.fidelity='pass'
 and exists(select 1 from public.product_images i where i.id=j.source_id and i.product_id=target)
 and exists(select 1 from storage.objects o where o.bucket_id='fashion-images' and o.name=target::text||'/'||j.id::text||'-1080.webp') order by j.created_at desc limit 1;
 if cached is not null then return cached;end if;
 perform public.ootd_cover_enqueue(target,job);
 update public.ootd_cover_jobs set purpose=variant,output_width=1080,output_height=case when variant='social_thumbnail_vertical' then 1920 else 1350 end where id=job;
 return job;
end $$;
revoke all on function public.ootd_cover_enqueue_variant(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.ootd_cover_enqueue_variant(uuid,uuid,text) to service_role;
-- Preserve existing catalog publication transaction and original-gallery restoration.
alter function public.ootd_cover_apply(uuid) rename to ootd_cover_apply_catalog;
create function public.ootd_cover_apply(job uuid) returns text language plpgsql security invoker set search_path='' as $$
declare j public.ootd_cover_jobs%rowtype;p public.products%rowtype;
begin
 select * into j from public.ootd_cover_jobs where id=job;
 if not found then return 'not_found';end if;
 if j.purpose='catalog_cover' then return public.ootd_cover_apply_catalog(job);end if;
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

create function public.ootd_cover_social_media(target uuid,kind text) returns text[] language sql stable security invoker set search_path='' as $$
 select coalesce(array_agg(j.product_id::text||'/'||j.id::text||'-1080.webp'),'{}'::text[]) from public.ootd_cover_jobs j
 join public.products p on p.id=j.product_id and p.updated_at=j.product_version and p.status='active' and p.deleted_at is null
 where j.product_id=target and j.state='published' and j.fidelity='pass' and j.pipeline_version='purpose-v4'
 and j.purpose=case when kind='stories' then 'social_thumbnail_vertical' else 'social_thumbnail_feed' end
 and exists(select 1 from public.product_images i where i.id=j.source_id and i.product_id=target)
 and exists(select 1 from storage.objects o where o.bucket_id='fashion-images' and o.name=j.product_id::text||'/'||j.id::text||'-1080.webp');
$$;
revoke all on function public.ootd_cover_social_media(uuid,text) from public,anon,authenticated;
grant execute on function public.ootd_cover_social_media(uuid,text) to service_role;
-- Add purpose-matched social images to the existing manual draft validator.
do $migration$
declare definition text;previous text:='select coalesce(array_agg(i.url),''{}'') into photos from public.product_images i where i.product_id=p.id and i.url is not null;';
begin
 select pg_get_functiondef('public.ootd_social_mutate_draft(uuid,bigint,text,text,text[])'::regprocedure) into definition;
 if position(previous in definition)=0 then raise exception 'social_validator_changed';end if;
 execute replace(definition,previous,previous||' photos:=photos||public.ootd_cover_social_media(p.id,kind);');
end $migration$;
