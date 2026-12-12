-- Validate before any public upload. Only the service worker may record explicit Owner approval.
alter table public.ootd_free_lookbook_jobs add column if not exists approved_source_object uuid,
 add column if not exists approved_source_version timestamptz;
create or replace function public.ootd_free_lookbook_preflight(target_job uuid, reviewer uuid, expected_hash text, source_object uuid, source_version timestamptz)
returns text language plpgsql set search_path to '' as $$
declare j public.ootd_free_lookbook_jobs%rowtype;p public.products%rowtype;n integer;total integer;
begin
 select * into j from public.ootd_free_lookbook_jobs where id=target_job;
 if not found then return 'not_found';end if;
 select * into p from public.products where id=j.product_id for update;
 select * into j from public.ootd_free_lookbook_jobs where id=target_job for update;
 if j.state='published' then return 'published';end if;
 if j.state not in ('review','approved') or reviewer is null or expected_hash is null or expected_hash !~ '^[a-f0-9]{64}$' or j.metrics->>'detail_sha256' is distinct from expected_hash or j.metrics->>'pipeline' is distinct from 'review-v2' then return 'not_approved';end if;
 if j.state='approved' and j.reviewed_by is distinct from reviewer then return 'not_approved';end if;
 if p.id is null or p.updated_at is distinct from j.product_version or p.status<>'active' or p.deleted_at is not null then return 'stale';end if;
 perform 1 from public.product_images where product_id=p.id for update;
 if not exists(select 1 from public.product_images i join storage.objects o on o.bucket_id='fashion-images' and o.name=i.url where i.id=j.source_id and i.product_id=p.id and i.url=p.id::text||'/'||i.id::text||'-1080.webp' and coalesce(i.alt,'') not like 'Visual AI:%' and coalesce(i.alt,'') not like 'Lookbook:%' and o.id=source_object and o.updated_at=source_version) then return 'stale';end if;
 select count(*) filter(where alt like 'Visual AI: Lookbook · %' or alt like 'Lookbook:%'),count(*) into n,total from public.product_images where product_id=p.id;
 if n>=2 or total>=60 then return 'gallery_full';end if;
 if exists(select 1 from public.ootd_free_lookbook_jobs k where k.product_id=p.id and k.source_id=j.source_id and k.id<>j.id and k.state in ('approved','published')) then return 'source_used';end if;
 update public.ootd_free_lookbook_jobs set state='approved',reviewed_by=reviewer,reviewed_at=coalesce(reviewed_at,now()),approved_source_object=source_object,approved_source_version=source_version where id=j.id;
 return 'approved';
end $$;
revoke all on function public.ootd_free_lookbook_preflight(uuid,uuid,text,uuid,timestamptz) from public,anon,authenticated;
grant execute on function public.ootd_free_lookbook_preflight(uuid,uuid,text,uuid,timestamptz) to service_role;
-- Metadata endpoint restricted to service role; storage is never directly mutated.
create or replace function public.ootd_free_lookbook_source_version(target_job uuid)
returns jsonb language sql stable set search_path to '' as $$
 select jsonb_build_object('id',o.id,'updated_at',o.updated_at) from public.ootd_free_lookbook_jobs j join storage.objects o on o.bucket_id='fashion-images' and o.name=j.product_id::text||'/'||j.source_id::text||'-1080.webp' where j.id=target_job
$$;
revoke all on function public.ootd_free_lookbook_source_version(uuid) from public,anon,authenticated;
grant execute on function public.ootd_free_lookbook_source_version(uuid) to service_role;
create or replace function ootd_private.expire_lookbook_claims()
returns integer language plpgsql set search_path to '' as $$
declare n integer;
begin
 update public.ootd_free_lookbook_jobs set state='failed',finished_at=now(),error_code='preview_timeout' where state in ('queued','generating') and created_at<now()-interval '15 minutes';
 get diagnostics n=row_count;return n;
end $$;
revoke all on function ootd_private.expire_lookbook_claims() from public,anon,authenticated;
grant execute on function ootd_private.expire_lookbook_claims() to service_role;
select cron.schedule('ootd-lookbook-expire','17 * * * *','select ootd_private.expire_lookbook_claims()') where not exists(select 1 from cron.job where jobname='ootd-lookbook-expire');

CREATE OR REPLACE FUNCTION public.ootd_free_lookbook_publish(target_job uuid, reviewer uuid, expected_hash text)
 RETURNS text
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare j public.ootd_free_lookbook_jobs%rowtype;p public.products%rowtype;n integer;total integer;prefix text;
begin
 select * into j from public.ootd_free_lookbook_jobs where id=target_job;
 if not found then return 'not_found';end if;
 select * into p from public.products where id=j.product_id for update;
 select * into j from public.ootd_free_lookbook_jobs where id=target_job for update;
 if j.state='published' then return 'published';end if;
 if j.state<>'approved' or j.reviewed_by is distinct from reviewer or reviewer is null or j.reviewed_at is null or j.metrics->>'detail_sha256' is distinct from expected_hash or expected_hash is null or expected_hash !~ '^[a-f0-9]{64}$' or j.metrics->>'pipeline' is distinct from 'review-v2' then return 'not_approved';end if;
 if p.id is null or p.updated_at is distinct from j.product_version or p.status<>'active' or p.deleted_at is not null then return 'stale';end if;
 perform 1 from public.product_images where product_id=p.id for update;
 if not exists(select 1 from public.product_images i where i.id=j.source_id and i.product_id=p.id and i.url=p.id::text||'/'||i.id::text||'-1080.webp' and i.alt not like 'Visual AI:%' and i.alt not like 'Lookbook:%') then return 'stale';end if;
 select count(*) filter(where alt like 'Visual AI: Lookbook · %' or alt like 'Lookbook:%'),count(*) into n,total from public.product_images where product_id=p.id;
 if n>=2 or total>=60 then return 'gallery_full';end if;
 if not exists(select 1 from storage.objects o where o.bucket_id='fashion-images' and o.name=p.id::text||'/'||j.source_id::text||'-1080.webp' and o.id=j.approved_source_object and o.updated_at=j.approved_source_version) then return 'stale';end if;
 prefix:=p.id::text||'/'||j.id::text;
 if (select count(*) from storage.objects where bucket_id='fashion-images' and name in (prefix||'-1080.webp',prefix||'-360.webp'))<>2 or not exists(select 1 from storage.objects where bucket_id='ootd-media-masters' and name=prefix||'-photo-master') then return 'missing_media';end if;
 set constraints public.product_images_unique_slot deferred;
 -- Move existing lookbooks to the front without deleting any original or existing lookbook.
 with positions as (select id,row_number() over(order by case when alt like 'Visual AI: Lookbook · %' or alt like 'Lookbook:%' then 0 else 1 end,position,id)-1 as idx from public.product_images where product_id=p.id)
 update public.product_images i set position=(case when o.idx>=n then o.idx+1 else o.idx end)::integer from positions o where i.id=o.id;
 insert into public.product_images(id,product_id,url,alt,position) values(j.id,p.id,prefix||'-1080.webp','Visual AI: Lookbook · '||p.name,n);
 update public.products set updated_at=now() where id=p.id;
 update public.ootd_free_lookbook_jobs set state='published',published_at=now(),error_code=null where id=j.id;
 -- Existing media rendition trigger reconciles eligible future drafts when feed JPEG is ready.
 return 'published';
end $function$;
