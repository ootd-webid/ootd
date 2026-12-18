alter table public.ootd_free_lookbook_jobs add column if not exists auto_dispatched_at timestamptz, add column if not exists auto_publish_attempts integer not null default 0;
CREATE OR REPLACE FUNCTION public.ootd_free_lookbook_preflight(target_job uuid, reviewer uuid, expected_hash text, source_object uuid, source_version timestamp with time zone)
 RETURNS text
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare j public.ootd_free_lookbook_jobs%rowtype;p public.products%rowtype;n integer;total integer;
begin
 select * into j from public.ootd_free_lookbook_jobs where id=target_job;
 if not found then return 'not_found';end if;
 select * into p from public.products where id=j.product_id for update;
 select * into j from public.ootd_free_lookbook_jobs where id=target_job for update;
 if j.state='published' then return 'published';end if;
 if j.state not in ('review','approved') or (reviewer is null and not coalesce(j.auto_dispatched_at>now()-interval '15 minutes' and j.metrics->>'mode'=j.mode and ((j.mode='cloudflare' and j.metrics->>'branding_version'='editorial-v2' and j.metrics#>>'{auto_quality,reason}' in ('minimal_edit','visual_review_required')) or (j.mode='preserve' and j.metrics->>'calls'='0' and j.estimated_neurons=0)),false)) or expected_hash is null or expected_hash !~ '^[a-f0-9]{64}$' or j.metrics->>'detail_sha256' is distinct from expected_hash or j.metrics->>'pipeline' is distinct from 'review-v2' then return 'not_approved';end if;
 if j.state='approved' and j.reviewed_by is distinct from reviewer and not (j.automatic_approval and reviewer is not null) then return 'not_approved';end if;
 if p.id is null or (reviewer is not null and p.updated_at is distinct from j.product_version) or p.status<>'active' or p.deleted_at is not null then return 'stale';end if;
 perform 1 from public.product_images where product_id=p.id for update;
 if not exists(select 1 from public.product_images i join storage.objects o on o.bucket_id='fashion-images' and o.name=i.url where i.id=j.source_id and i.product_id=p.id and i.url=p.id::text||'/'||i.id::text||'-1080.webp' and (i.position=0 or (i.position=1 and (j.mode='preserve' and exists(select 1 from public.ootd_free_lookbook_jobs sibling join public.product_images cover on cover.id=sibling.id and cover.product_id=p.id and cover.position=0 where sibling.product_id=p.id and sibling.source_id=j.source_id and sibling.state='published' and sibling.mode='cloudflare' and sibling.metrics->>'source_sha256'=j.metrics->>'source_sha256')))) and coalesce(i.alt,'') not like 'Visual AI:%' and coalesce(i.alt,'') not like 'Lookbook:%' and o.id=source_object and o.updated_at=source_version) then return 'stale';end if;
 select count(*) filter(where alt like 'Visual AI: Lookbook · %' or alt like 'Lookbook:%'),count(*) into n,total from public.product_images where product_id=p.id;
 if (n>=1 and not (n=1 and (j.mode='preserve' and exists(select 1 from public.ootd_free_lookbook_jobs sibling join public.product_images cover on cover.id=sibling.id and cover.product_id=p.id and cover.position=0 where sibling.product_id=p.id and sibling.source_id=j.source_id and sibling.state='published' and sibling.mode='cloudflare' and sibling.metrics->>'source_sha256'=j.metrics->>'source_sha256')))) or total>=60 then return 'gallery_full';end if;
 if exists(select 1 from public.ootd_free_lookbook_jobs k where k.product_id=p.id and k.source_id=j.source_id and k.id<>j.id and k.state in ('approved','published') and not (k.state='published' and k.mode='cloudflare' and (j.mode='preserve' and exists(select 1 from public.ootd_free_lookbook_jobs sibling join public.product_images cover on cover.id=sibling.id and cover.product_id=p.id and cover.position=0 where sibling.product_id=p.id and sibling.source_id=j.source_id and sibling.state='published' and sibling.mode='cloudflare' and sibling.metrics->>'source_sha256'=j.metrics->>'source_sha256')))) then return 'source_used';end if;
 update public.ootd_free_lookbook_jobs set state='approved',product_version=p.updated_at,automatic_approval=(reviewer is null),reviewed_by=reviewer,reviewed_at=coalesce(reviewed_at,now()),approved_source_object=source_object,approved_source_version=source_version where id=j.id;
 return 'approved';
end $function$;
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
 if j.state<>'approved' or j.reviewed_by is distinct from reviewer or (reviewer is null and not (j.automatic_approval and coalesce(j.auto_dispatched_at>now()-interval '15 minutes' and j.metrics->>'mode'=j.mode and ((j.mode='cloudflare' and j.metrics->>'branding_version'='editorial-v2' and j.metrics#>>'{auto_quality,reason}' in ('minimal_edit','visual_review_required')) or (j.mode='preserve' and j.metrics->>'calls'='0' and j.estimated_neurons=0)),false))) or j.reviewed_at is null or j.metrics->>'detail_sha256' is distinct from expected_hash or expected_hash is null or expected_hash !~ '^[a-f0-9]{64}$' or j.metrics->>'pipeline' is distinct from 'review-v2' then return 'not_approved';end if;
 if p.id is null or p.updated_at is distinct from j.product_version or p.status<>'active' or p.deleted_at is not null then return 'stale';end if;
 perform 1 from public.product_images where product_id=p.id for update;
 if not exists(select 1 from public.product_images i where i.id=j.source_id and i.product_id=p.id and i.url=p.id::text||'/'||i.id::text||'-1080.webp' and (i.position=0 or (i.position=1 and (j.mode='preserve' and exists(select 1 from public.ootd_free_lookbook_jobs sibling join public.product_images cover on cover.id=sibling.id and cover.product_id=p.id and cover.position=0 where sibling.product_id=p.id and sibling.source_id=j.source_id and sibling.state='published' and sibling.mode='cloudflare' and sibling.metrics->>'source_sha256'=j.metrics->>'source_sha256')))) and coalesce(i.alt,'') not like 'Visual AI:%' and coalesce(i.alt,'') not like 'Lookbook:%') then return 'stale';end if;
 select count(*) filter(where alt like 'Visual AI: Lookbook · %' or alt like 'Lookbook:%'),count(*) into n,total from public.product_images where product_id=p.id;
 if (n>=1 and not (n=1 and (j.mode='preserve' and exists(select 1 from public.ootd_free_lookbook_jobs sibling join public.product_images cover on cover.id=sibling.id and cover.product_id=p.id and cover.position=0 where sibling.product_id=p.id and sibling.source_id=j.source_id and sibling.state='published' and sibling.mode='cloudflare' and sibling.metrics->>'source_sha256'=j.metrics->>'source_sha256')))) or total>=60 then return 'gallery_full';end if;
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
-- Dispatch only completed previews. Rotate the private ticket so an old generation request cannot publish twice.
create or replace function ootd_private.dispatch_ready_lookbook() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.metrics->>'pipeline' is distinct from 'review-v2' or new.metrics->>'mode' is distinct from new.mode
 or (new.mode='cloudflare' and (new.metrics->>'branding_version' is distinct from 'editorial-v2' or coalesce(new.metrics#>>'{auto_quality,reason}','') not in ('minimal_edit','visual_review_required')))
 or new.auto_publish_attempts>=3 or (new.state='approved' and not new.automatic_approval) then return new;end if;
 new.ticket:=gen_random_uuid();
 new.auto_dispatched_at:=clock_timestamp();
 new.auto_publish_attempts:=new.auto_publish_attempts+1;
 perform net.http_post(url:='https://iwpnvfoyjxhgaiegnaza.supabase.co/functions/v1/ootd-cover',
 headers:=jsonb_build_object('Content-Type','application/json','x-ootd-auto-cover-ticket',new.ticket::text),
 body:=jsonb_build_object('action','free_auto_publish','job_id',new.id),timeout_milliseconds:=75000);
 return new;
end $$;
revoke all on function ootd_private.dispatch_ready_lookbook() from public,anon,authenticated;
drop trigger if exists dispatch_ready_lookbook on public.ootd_free_lookbook_jobs;
create trigger dispatch_ready_lookbook before update of state on public.ootd_free_lookbook_jobs
 for each row when (new.state in ('review','approved') and (old.state='generating' or (new.state=old.state and (old.auto_dispatched_at is null or old.auto_dispatched_at<now()-interval '5 minutes'))))
 execute function ootd_private.dispatch_ready_lookbook();
create or replace function ootd_private.retry_ready_lookbook() returns void language sql security definer set search_path='' as $$
 update public.ootd_free_lookbook_jobs set state=state where id in (
 select j.id from public.ootd_free_lookbook_jobs j join public.products p on p.id=j.product_id
 where (j.state='review' or (j.state='approved' and j.automatic_approval)) and j.auto_publish_attempts<3
 and p.status='active' and p.deleted_at is null and j.metrics->>'pipeline'='review-v2'
 and (j.auto_dispatched_at is null or j.auto_dispatched_at<now()-interval '5 minutes')
 and (j.mode='preserve' or (j.metrics->>'branding_version'='editorial-v2' and j.metrics#>>'{auto_quality,reason}' in ('minimal_edit','visual_review_required')))
 order by j.auto_publish_attempts,j.created_at limit 3 for update of j skip locked);
$$;
revoke all on function ootd_private.retry_ready_lookbook() from public,anon,authenticated;
select cron.schedule('ootd-lookbook-ready-retry','*/5 * * * *','select ootd_private.retry_ready_lookbook()');