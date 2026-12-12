-- Single primary generation policy; preserve historical gallery assets and publication receipts.
alter table public.ootd_free_lookbook_jobs add column if not exists automatic_approval boolean not null default false;
CREATE OR REPLACE FUNCTION public.ootd_free_lookbook_reserve(target uuid, original uuid, render_mode text)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare v timestamptz; new_ticket uuid; utc_day timestamptz:=date_trunc('day',now() at time zone 'UTC') at time zone 'UTC';
begin
 if render_mode is null or render_mode not in ('preserve','cloudflare') then return null;end if;
 perform pg_advisory_xact_lock(704481125::bigint);
 if (select count(*) from public.ootd_free_lookbook_jobs where mode=render_mode and created_at>=utc_day)>=(case when render_mode='cloudflare' then 5 else 2 end) then return null;end if;
 if exists(select 1 from public.ootd_free_lookbook_jobs where state in ('queued','generating') and created_at>now()-interval '10 minutes') then return null;end if;
 select p.updated_at into v from public.products p join public.product_images i on i.product_id=p.id where p.id=target and p.status='active' and p.deleted_at is null and i.id=original and i.position=0 and i.url=p.id::text||'/'||i.id::text||'-1080.webp' and coalesce(i.alt,'') not like 'Visual AI:%' and coalesce(i.alt,'') not like 'Lookbook:%';
 if not found then return null;end if;
 if (select count(*) from public.product_images where product_id=target)>=60 then return null;end if;
 if (select count(*) from public.product_images i where i.product_id=target and (i.alt like 'Visual AI: Lookbook · %' or i.alt like 'Lookbook:%'))>=1 then return null;end if;
 if exists(select 1 from public.ootd_free_lookbook_jobs j where j.product_id=target and j.state in ('queued','generating','review','approved','published')) then return null;end if;
 insert into public.ootd_free_lookbook_jobs(product_id,source_id,product_version,mode,estimated_neurons) values(target,original,v,render_mode,case when render_mode='preserve' then 0 else 140 end) on conflict do nothing returning ticket into new_ticket;
 return new_ticket;
end $function$;

CREATE OR REPLACE FUNCTION public.ootd_free_lookbook_claim(run_ticket uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare j public.ootd_free_lookbook_jobs%rowtype;
begin
 perform pg_advisory_xact_lock(704481125::bigint);
 update public.ootd_free_lookbook_jobs t set state='generating',claimed_at=now() where t.ticket=run_ticket and t.state='queued' and t.created_at>now()-interval '5 minutes' and exists(select 1 from public.products p join public.product_images i on i.product_id=p.id where p.id=t.product_id and p.updated_at=t.product_version and p.status='active' and p.deleted_at is null and i.id=t.source_id and i.position=0 and i.url=p.id::text||'/'||i.id::text||'-1080.webp' and coalesce(i.alt,'') not like 'Visual AI:%' and coalesce(i.alt,'') not like 'Lookbook:%') and (select count(*) from public.product_images i where i.product_id=t.product_id and (i.alt like 'Visual AI: Lookbook · %' or i.alt like 'Lookbook:%'))<1 returning * into j;
 if not found then return null;end if;
 return jsonb_build_object('id',j.id,'product_id',j.product_id,'source_id',j.source_id,'product_version',j.product_version,'mode',j.mode,'automated_brand',j.automated_brand);
end $function$;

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
 if j.state not in ('review','approved') or (reviewer is null and not coalesce(j.automated_brand and j.mode='cloudflare' and j.metrics->'auto_quality'->'pass'='true'::jsonb and j.metrics->>'branding_version'='editorial-v2',false)) or expected_hash is null or expected_hash !~ '^[a-f0-9]{64}$' or j.metrics->>'detail_sha256' is distinct from expected_hash or j.metrics->>'pipeline' is distinct from 'review-v2' then return 'not_approved';end if;
 if j.state='approved' and j.reviewed_by is distinct from reviewer and not (j.automatic_approval and reviewer is not null) then return 'not_approved';end if;
 if p.id is null or p.updated_at is distinct from j.product_version or p.status<>'active' or p.deleted_at is not null then return 'stale';end if;
 perform 1 from public.product_images where product_id=p.id for update;
 if not exists(select 1 from public.product_images i join storage.objects o on o.bucket_id='fashion-images' and o.name=i.url where i.id=j.source_id and i.product_id=p.id and i.url=p.id::text||'/'||i.id::text||'-1080.webp' and i.position=0 and coalesce(i.alt,'') not like 'Visual AI:%' and coalesce(i.alt,'') not like 'Lookbook:%' and o.id=source_object and o.updated_at=source_version) then return 'stale';end if;
 select count(*) filter(where alt like 'Visual AI: Lookbook · %' or alt like 'Lookbook:%'),count(*) into n,total from public.product_images where product_id=p.id;
 if n>=1 or total>=60 then return 'gallery_full';end if;
 if exists(select 1 from public.ootd_free_lookbook_jobs k where k.product_id=p.id and k.source_id=j.source_id and k.id<>j.id and k.state in ('approved','published')) then return 'source_used';end if;
 update public.ootd_free_lookbook_jobs set state='approved',automatic_approval=(reviewer is null),reviewed_by=reviewer,reviewed_at=coalesce(reviewed_at,now()),approved_source_object=source_object,approved_source_version=source_version where id=j.id;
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
 if j.state<>'approved' or j.reviewed_by is distinct from reviewer or (reviewer is null and not (j.automatic_approval and coalesce(j.automated_brand and j.mode='cloudflare' and j.metrics->'auto_quality'->'pass'='true'::jsonb and j.metrics->>'branding_version'='editorial-v2',false))) or j.reviewed_at is null or j.metrics->>'detail_sha256' is distinct from expected_hash or expected_hash is null or expected_hash !~ '^[a-f0-9]{64}$' or j.metrics->>'pipeline' is distinct from 'review-v2' then return 'not_approved';end if;
 if p.id is null or p.updated_at is distinct from j.product_version or p.status<>'active' or p.deleted_at is not null then return 'stale';end if;
 perform 1 from public.product_images where product_id=p.id for update;
 if not exists(select 1 from public.product_images i where i.id=j.source_id and i.product_id=p.id and i.url=p.id::text||'/'||i.id::text||'-1080.webp' and i.position=0 and coalesce(i.alt,'') not like 'Visual AI:%' and coalesce(i.alt,'') not like 'Lookbook:%') then return 'stale';end if;
 select count(*) filter(where alt like 'Visual AI: Lookbook · %' or alt like 'Lookbook:%'),count(*) into n,total from public.product_images where product_id=p.id;
 if n>=1 or total>=60 then return 'gallery_full';end if;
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

CREATE OR REPLACE FUNCTION ootd_private.lookbook_ready_photo(target uuid, channel text, excluded uuid)
 RETURNS text
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select i.url from public.product_images i
 join public.products p on p.id=i.product_id and p.status='active' and p.deleted_at is null
 join storage.objects source on source.bucket_id='fashion-images' and source.name=i.url
 join public.ootd_social_media_jobs j on j.source_object=source.id and j.source_version=source.updated_at and j.source_bucket=source.bucket_id and j.source_path=source.name and j.purpose='feed' and j.state='ready'
 join storage.objects output on output.bucket_id='ootd-social-media' and output.name=j.output_path
 where i.product_id=target and i.alt like 'Visual AI: Lookbook · %'
 and i.url=target::text||'/'||i.id::text||'-1080.webp'
 and i.position=0
 order by i.position,i.id
 limit 1
$function$;

CREATE OR REPLACE FUNCTION ootd_private.threads_ai_photo(target uuid)
 RETURNS text
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select i.url from public.product_images i
 where i.product_id=target and i.alt like 'Visual AI: Lookbook · %' and i.url like target::text||'/%'
 and exists(select 1 from storage.objects o where o.bucket_id='fashion-images' and o.name=i.url)
 and i.position=0
 order by i.position,i.id
 limit 1
$function$;

CREATE OR REPLACE FUNCTION ootd_private.lookbook_reconcile_drafts(target uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare d record;replacement text;meta_count int:=0;threads_count int:=0;
begin
 -- Never modify a remote publication receipt, an in-flight send, editorial copy, reels, or text.
 for d in select q.id,q.platform from public.ootd_social_queue q
 join public.products p on p.id=q.product_id and p.status='active' and p.deleted_at is null and p.affiliate_url=q.affiliate_url
 where q.product_id=target and q.slot>now() and q.state='draft' and q.archived_at is null and not q.editorial
 and q.content_kind in ('photo','multi')
 and not exists(select 1 from public.ootd_social_publications pub where pub.queue_id=q.id)
 and (cardinality(q.media_paths)<>1 or exists(select 1 from unnest(q.media_paths) x(path) where not exists(select 1 from public.product_images i where i.product_id=target and i.url=x.path and i.position=0 and i.alt like 'Visual AI: Lookbook · %')))
 order by q.slot,q.id for update of q skip locked
 loop
  replacement:=ootd_private.lookbook_ready_photo(target,split_part(d.platform,'_',1),d.id);
  if replacement is not null then
   update public.ootd_social_queue set media_paths=array[replacement],content_kind='photo',edited_at=now()
   where id=d.id and state='draft' and not exists(select 1 from public.ootd_social_publications pub where pub.queue_id=d.id);
   if found then meta_count:=meta_count+1;end if;
  end if;
 end loop;
 for d in select q.id from public.ootd_threads_queue q
 join public.products p on p.id=q.product_id and p.status='active' and p.deleted_at is null and p.affiliate_url=q.affiliate_url
 where q.product_id=target and q.slot>now() and q.state='queued' and q.content_kind='photo'
 and q.remote_id is null and q.ticket is null and q.dispatched_at is null and q.video_container_id is null
 and (cardinality(q.media_paths)<>1 or exists(select 1 from unnest(q.media_paths) x(path) where not exists(select 1 from public.product_images i where i.product_id=target and i.url=x.path and i.position=0 and i.alt like 'Visual AI: Lookbook · %')))
 order by q.slot,q.id for update of q skip locked
 loop
  replacement:=ootd_private.lookbook_ready_photo(target,'threads',d.id);
  if replacement is not null then
   update public.ootd_threads_queue set media_paths=array[replacement],updated_at=now()
   where id=d.id and state='queued' and ticket is null and remote_id is null and dispatched_at is null;
   if found then threads_count:=threads_count+1;end if;
  end if;
 end loop;
 return jsonb_build_object('meta',meta_count,'threads',threads_count);
end $function$;
create or replace function ootd_private.dispatch_branded_primary_lookbook()
returns void language plpgsql security definer set search_path='' as $$
declare candidate record;run_ticket uuid;utc_day timestamptz:=date_trunc('day',now() at time zone 'UTC') at time zone 'UTC';
begin
 if not pg_try_advisory_xact_lock(704481125::bigint) then return;end if;
 if (select count(*) from public.ootd_free_lookbook_jobs where mode='cloudflare' and created_at>=utc_day)>=5
 or exists(select 1 from public.ootd_free_lookbook_jobs where state in ('queued','generating') and created_at>now()-interval '15 minutes')
 or (select coalesce(sum(case when metadata->>'size' ~ '^[0-9]+$' then (metadata->>'size')::bigint else 0 end),0) from storage.objects)>=750000000 then return;end if;
 select p.id product_id,p.updated_at,i.id source_id into candidate
 from public.products p join public.product_images i on i.product_id=p.id and i.position=0
 join storage.objects src on src.bucket_id='fashion-images' and src.name=i.url
 where p.status='active' and p.deleted_at is null and p.first_published_at is not null
 and i.url=p.id::text||'/'||i.id::text||'-1080.webp'
 and coalesce(i.alt,'') not like 'Visual AI:%' and coalesce(i.alt,'') not like 'Lookbook:%'
 and (select count(*) from public.product_images pi where pi.product_id=p.id)<60
 and not exists(select 1 from public.product_images old where old.product_id=p.id and (old.alt like 'Visual AI: Lookbook · %' or old.alt like 'Lookbook:%'))
 and not exists(select 1 from public.ootd_free_lookbook_jobs j where j.product_id=p.id and (j.state in ('queued','generating','review','approved','published') or (j.automated_brand and j.product_version=p.updated_at)))
 order by p.first_published_at,p.id limit 1;
 if not found then return;end if;
 insert into public.ootd_free_lookbook_jobs(product_id,source_id,product_version,mode,estimated_neurons,automated_brand)
 values(candidate.product_id,candidate.source_id,candidate.updated_at,'cloudflare',140,true) on conflict do nothing returning ticket into run_ticket;
 if run_ticket is null then return;end if;
 perform net.http_post(url:='https://iwpnvfoyjxhgaiegnaza.supabase.co/functions/v1/ootd-cloudflare-lookbook',headers:=jsonb_build_object('Content-Type','application/json','x-ootd-free-lookbook-ticket',run_ticket::text),body:='{}'::jsonb,timeout_milliseconds:=115000);
end $$;
revoke all on function ootd_private.dispatch_branded_primary_lookbook() from public,anon,authenticated;
