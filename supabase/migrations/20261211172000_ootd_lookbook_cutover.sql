-- Install the Lookbook catalog schema on both upgraded and fresh databases.
alter table public.ootd_cover_jobs
 add column if not exists secondary_id uuid,
 add column if not exists secondary_source_id uuid;
create unique index if not exists ootd_cover_jobs_secondary_id_key on public.ootd_cover_jobs(secondary_id);

alter table public.ootd_cover_jobs drop constraint if exists ootd_cover_secondary_pair;
alter table public.ootd_cover_jobs add constraint ootd_cover_secondary_pair check (
  (secondary_id is null and secondary_source_id is null)
  or (purpose='catalog_cover' and secondary_id is not null and secondary_source_id is not null and secondary_source_id<>source_id)
 );

CREATE OR REPLACE FUNCTION public.ootd_cover_enqueue(target uuid, job uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare v timestamptz; ids uuid[]; first_id uuid; ai_count integer;
begin
 select updated_at into v from public.products where id=target and deleted_at is null and status='active' for update;
 if not found then raise exception 'product_unavailable';end if;
 select array_agg(i.id order by i.position,i.id),count(*) filter(where exists(select 1 from public.ootd_cover_jobs j where (j.id=i.id or j.secondary_id=i.id) and j.product_id=target and j.state='published'))
 into ids,ai_count from public.product_images i where i.product_id=target;
 select i.id into first_id from public.product_images i where i.product_id=target and not exists(select 1 from public.ootd_cover_jobs j where (j.id=i.id or j.secondary_id=i.id) and j.product_id=target and j.state='published') and coalesce(i.alt,'') not like 'Visual AI:%' order by i.position,i.id limit 1;
 if first_id is null or cardinality(ids)-ai_count>=60 or ai_count>2 then raise exception 'gallery_unavailable';end if;
 insert into public.ootd_cover_jobs(id,product_id,product_version,original_ids,source_id,pipeline_version) values(job,target,v,ids,first_id,'catalog-lookbook-v1');
 return job;
end $function$;

CREATE OR REPLACE FUNCTION public.ootd_cover_apply_catalog(job uuid)
 RETURNS text
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare j public.ootd_cover_jobs%rowtype;p public.products%rowtype;ids uuid[];originals uuid[];prefix text;alternate_prefix text;target uuid;cfg public.ootd_cover_settings%rowtype;
begin
 select product_id into target from public.ootd_cover_jobs where id=job;
 if not found then return 'not_found';end if;
 select * into cfg from public.ootd_cover_settings where id for share;
 select * into p from public.products where id=target for update;
 select * into j from public.ootd_cover_jobs where id=job for update;
 if not found then return 'not_found';end if;
 if j.state='published' then return 'published';end if;
 if j.state<>'ready' or j.fidelity is distinct from 'pass' then return 'not_ready';end if;
 if j.pipeline_version is distinct from 'catalog-lookbook-v1' or j.verification_result->>'lookbook' is distinct from 'true' then return 'catalog_pipeline_retired';end if;
 if j.output_width is distinct from 1080 or j.output_height is distinct from 1080 then return 'invalid_dimensions';end if;
 if j.automatic and (not cfg.enabled or cfg.enabled_since is null or j.created_at<cfg.enabled_since) then return 'automation_disabled';end if;
 if p.id is null or p.deleted_at is not null or p.status<>'active' or p.updated_at is distinct from j.product_version then return 'stale';end if;
 select array_agg(id order by position,id) into ids from public.product_images where product_id=p.id;
 select array_agg(i.id order by i.position,i.id) into originals from public.product_images i where i.product_id=p.id and not exists(select 1 from public.ootd_cover_jobs old where (old.id=i.id or old.secondary_id=i.id) and old.product_id=p.id and old.state='published');
 if ids is distinct from j.original_ids or coalesce(cardinality(originals),0) not between 1 and (case when j.secondary_id is null then 59 else 58 end) then return 'stale';end if;
 prefix:=p.id::text||'/'||j.id::text;
 if (select count(*) from storage.objects where bucket_id='fashion-images' and name in (prefix||'-1080.webp',prefix||'-360.webp'))<>2 then return 'missing_media';end if;
 if j.secondary_id is not null then
  if not(j.secondary_source_id=any(originals)) or j.secondary_source_id=j.source_id then return 'stale';end if;
  alternate_prefix:=p.id::text||'/'||j.secondary_id::text;
  if (select count(*) from storage.objects where bucket_id='fashion-images' and name in (alternate_prefix||'-1080.webp',alternate_prefix||'-360.webp'))<>2 then return 'missing_media';end if;
 end if;
 set constraints public.product_images_unique_slot deferred;
 delete from public.product_images i where i.product_id=p.id and not(i.id=any(originals));
 update public.product_images i set position=o.n+case when j.secondary_id is null then 0 else 1 end from unnest(originals) with ordinality o(id,n) where i.product_id=p.id and i.id=o.id;
 insert into public.product_images(id,product_id,url,alt,position) values(j.id,p.id,prefix||'-1080.webp','Visual AI: Lookbook · '||p.name,0);
 if j.secondary_id is not null then
  insert into public.product_images(id,product_id,url,alt,position)
  values(j.secondary_id,p.id,alternate_prefix||'-1080.webp','Visual AI: Lookbook · '||p.name,1);
 end if;
 update public.products set updated_at=now() where id=p.id;
 update public.ootd_cover_jobs set state='published',updated_at=now() where id=j.id;
 return 'published';
end $function$;

create or replace function public.ootd_cover_restore(target uuid) returns text language plpgsql security invoker set search_path='' as $$
declare ids uuid[];removed integer;
begin
 perform 1 from public.products where id=target and deleted_at is null for update;
 if not found then return 'not_found';end if;
 if exists(select 1 from public.ootd_cover_jobs where product_id=target and state in ('queued','generating','generated','processing','ready')) then return 'busy';end if;
 select array_agg(i.id order by i.position,i.id) into ids from public.product_images i where i.product_id=target and not exists(select 1 from public.ootd_cover_jobs j where (j.id=i.id or j.secondary_id=i.id) and j.product_id=target and j.state='published');
 if coalesce(cardinality(ids),0)=0 then return 'no_original';end if;
 set constraints public.product_images_unique_slot deferred;
 delete from public.product_images i where i.product_id=target and not(i.id=any(ids));
 get diagnostics removed=row_count;
 if removed=0 then return 'unchanged';end if;
 update public.product_images i set position=o.n-1 from unnest(ids) with ordinality o(id,n) where i.product_id=target and i.id=o.id;
 update public.products set updated_at=now() where id=target;
 return 'restored';
end $$;

CREATE OR REPLACE FUNCTION public.ootd_cover_apply(job uuid)
 RETURNS text
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare j public.ootd_cover_jobs%rowtype;p public.products%rowtype;
begin
 select * into j from public.ootd_cover_jobs where id=job;
 if not found then return 'not_found';end if;
 if j.purpose='catalog_cover' then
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
end $function$;

CREATE OR REPLACE FUNCTION public.ootd_cover_enqueue_variant(target uuid, job uuid, variant text)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare cached uuid;v timestamptz;
begin
 if variant not in ('catalog_cover','social_thumbnail_feed','social_thumbnail_vertical') or variant is null then raise exception 'invalid_purpose';end if;
 select updated_at into v from public.products where id=target and status='active' and deleted_at is null for update;
 if not found then raise exception 'product_unavailable';end if;
 select j.id into cached from public.ootd_cover_jobs j where j.product_id=target and (j.product_version=v or (variant='catalog_cover' and j.updated_at=v and exists(select 1 from public.product_images active where active.id=j.id and active.product_id=target and active.position=0))) and j.purpose=variant and j.pipeline_version=case when variant='catalog_cover' then 'catalog-lookbook-v1' else 'purpose-v4' end and j.state='published' and j.fidelity='pass'
 and exists(select 1 from public.product_images i where i.id=j.source_id and i.product_id=target)
 and exists(select 1 from storage.objects o where o.bucket_id='fashion-images' and o.name=target::text||'/'||j.id::text||'-1080.webp') order by j.created_at desc limit 1;
 if cached is not null then return cached;end if;
 perform public.ootd_cover_enqueue(target,job);
 update public.ootd_cover_jobs set purpose=variant,pipeline_version=case when variant='catalog_cover' then 'catalog-lookbook-v1' else 'purpose-v4' end,output_width=1080,output_height=case when variant='catalog_cover' then 1080 when variant='social_thumbnail_vertical' then 1920 else 1350 end where id=job;
 return job;
end $function$;

-- Keep the installed dispatch credentials and change only catalog recovery and eligibility.
do $$
declare
 definition text:=pg_get_functiondef('public.ootd_cover_tick()'::regprocedure);
 old_recovery text:=$old$x.pipeline_version in ('catalog-square-v5','catalog-square-v6')$old$;
 new_recovery text:=$new$x.pipeline_version='catalog-lookbook-v1' and x.verification_result->>'lookbook'='true'$new$;
 busy_guard text:=$guard$ if exists(select 1 from public.ootd_cover_jobs where state in ('generating','processing')) then return null;end if;$guard$;
 retired_guard text:=$guard$ update public.ootd_cover_jobs set state='failed',error_code='catalog_pipeline_retired',updated_at=now()
 where purpose='catalog_cover' and pipeline_version is distinct from 'catalog-lookbook-v1' and state in ('queued','generated','ready');
$guard$;
begin
 if position(old_recovery in definition)=0 or position(busy_guard in definition)=0 then
  raise exception 'Unexpected cover scheduler definition';
 end if;
 definition:=replace(definition,old_recovery,new_recovery);
 definition:=replace(definition,busy_guard,retired_guard||busy_guard);
 execute definition;
end $$;

create or replace function ootd_private.threads_ai_photo(target uuid) returns text language sql stable set search_path='' as $$
 select i.url from public.product_images i
 where i.product_id=target and i.alt like 'Visual AI: Lookbook · %' and i.url like target::text||'/%'
 and exists(select 1 from storage.objects o where o.bucket_id='fashion-images' and o.name=i.url)
 order by (select max(q.slot) from public.ootd_threads_queue q where q.product_id=target and q.state not in ('failed','cancelled') and i.url=any(q.media_paths)) nulls first,i.position,i.id
 limit 1
$$;
revoke all on function ootd_private.threads_ai_photo(uuid) from public,anon,authenticated;
grant execute on function ootd_private.threads_ai_photo(uuid) to service_role;

create or replace function public.ootd_threads_lookbook_photo(target uuid) returns text
language sql stable security invoker set search_path='' as $$
 select ootd_private.threads_ai_photo(target)
$$;
revoke all on function public.ootd_threads_lookbook_photo(uuid) from public,anon,authenticated;
grant execute on function public.ootd_threads_lookbook_photo(uuid) to service_role;

CREATE OR REPLACE FUNCTION ootd_private.social_media_refs(retain boolean)
 RETURNS TABLE(bucket text, path text, purpose text, slot timestamp with time zone)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select distinct case when q.content_kind='reels' then 'product-videos' else 'fashion-images' end,
 case when q.content_kind='photo' and coalesce(i.alt,'') like 'Visual AI:%' and coalesce(i.alt,'') not like 'Visual AI: Lookbook · %'
      then case when cardinality(v.paths)=1 then v.paths[1] else x.path end else x.path end,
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
  or (q.content_kind<>'reels' and (i.url is not null or x.path=any(v.paths)))
  or (retain and pub.state in ('queued','preparing','retry','sending','submitted','uncertain','published','failed'))
 )
 union
 select distinct 'fashion-images'::text,
 case when coalesce(i.alt,'') like 'Visual AI:%' and coalesce(i.alt,'') not like 'Visual AI: Lookbook · %' and cardinality(v.paths)=1 then v.paths[1] else x.path end,
 'feed'::text,q.slot
 from public.ootd_threads_queue q
 join public.products p on p.id=q.product_id and p.status='active' and p.deleted_at is null and p.affiliate_url=q.affiliate_url
 cross join lateral unnest(q.media_paths) x(path)
 left join public.product_images i on i.product_id=q.product_id and i.url=x.path
 cross join lateral (select public.ootd_cover_social_media(q.product_id,'photo') as paths) v
 where q.content_kind='photo'
 and ((q.state in ('generating','queued','preparing') and q.slot>=now()-interval '15 minutes' and q.slot<now()+interval '72 hours')
 or (q.state='failed' and q.error_code='social_rendition_pending' and q.remote_id is null and q.slot>now()-interval '24 hours')
 or (retain and (q.state in ('sending','uncertain') or (q.state='published' and q.updated_at>now()-interval '1 hour'))))
 and ((i.url is not null and (coalesce(i.alt,'') not like 'Visual AI:%' or i.alt like 'Visual AI: Lookbook · %')) or x.path=any(v.paths) or (coalesce(i.alt,'') like 'Visual AI:%' and coalesce(i.alt,'') not like 'Visual AI: Lookbook · %' and cardinality(v.paths)=1))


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

-- The scheduler keeps its current caption, video and cooldown policy.
do $$
declare
 definition text:=pg_get_functiondef('ootd_private.social_schedule_minute(timestamp without time zone)'::regprocedure);
 old_photos text:=$old$select coalesce(array_agg(i.url order by i.position,i.id),'{}') into photos from public.product_images i where i.product_id=picked.id and i.url is not null and not exists(select 1 from public.ootd_social_queue q where split_part(q.platform,'_',1)=channel and i.url=any(q.media_paths));$old$;
 new_photos text:=$new$select coalesce(array_agg(i.url order by last_use.slot asc nulls first,i.position,i.id),'{}') into photos
    from public.product_images i
    left join lateral (select max(q.slot) as slot from public.ootd_social_queue q
     where q.product_id=picked.id and split_part(q.platform,'_',1)=channel and q.state<>'deleted'
      and q.archived_at is null and i.url=any(q.media_paths)) last_use on true
    where i.product_id=picked.id and i.alt like 'Visual AI: Lookbook · %'
     and exists(select 1 from storage.objects o where o.bucket_id='fashion-images' and o.name=i.url);$new$;
begin
 if position(new_photos in definition)>0 then return;end if;
 if position(old_photos in definition)=0 then raise exception 'Unexpected social photo scheduler definition';end if;
 definition:=replace(definition,old_photos,new_photos);
 definition:=replace(definition,$old$when cardinality(photos)>1 then 'multi' when cardinality(photos)>0 then 'photo'$old$,$new$when cardinality(photos)>0 then 'photo'$new$);
 execute definition;
end $$;
