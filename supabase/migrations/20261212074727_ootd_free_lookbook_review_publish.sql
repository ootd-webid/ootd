-- Review-only rendering remains isolated from catalog publication.
alter table public.ootd_free_lookbook_jobs drop constraint ootd_free_lookbook_jobs_state_check,
 add constraint ootd_free_lookbook_jobs_state_check check(state in ('queued','generating','review','failed','approved','published','rejected'));
alter table public.ootd_free_lookbook_jobs add column if not exists reviewed_by uuid,
 add column if not exists reviewed_at timestamptz, add column if not exists published_at timestamptz;
alter table public.ootd_free_lookbook_jobs drop constraint ootd_free_lookbook_jobs_estimated_neurons_check,
 add constraint ootd_free_lookbook_jobs_estimated_neurons_check check(estimated_neurons between 110 and 140);
alter table public.ootd_free_lookbook_jobs alter column estimated_neurons set default 140;
-- Old pilot has a documented motif mismatch. It cannot be approved or published.
update public.ootd_free_lookbook_jobs set state='rejected',error_code='motif_mismatch',reviewed_at=now()
where id='e68944d4-3052-4cd8-b07e-4253c11af041' and state='review';
create or replace function public.ootd_free_lookbook_publish(target_job uuid,reviewer uuid,expected_hash text)
returns text language plpgsql set search_path to '' as $function$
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
revoke all on function public.ootd_free_lookbook_publish(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.ootd_free_lookbook_publish(uuid,uuid,text) to service_role;
