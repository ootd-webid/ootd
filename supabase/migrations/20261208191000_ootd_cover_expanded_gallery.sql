-- Retain all originals; reserve one of sixty gallery slots for the AI cover.
-- Keep existing RPC security, locks, snapshots, retry policy and scheduler.
CREATE OR REPLACE FUNCTION ootd_private.cover_recovery_candidate(since timestamp with time zone)
 RETURNS uuid
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select p.id from public.products p
 where p.deleted_at is null and p.status='active' and p.first_published_at>=since
 and (select count(*) from public.product_images i where i.product_id=p.id) between 1 and 59
 and not exists(select 1 from public.product_images i where i.product_id=p.id and coalesce(i.alt,'') like 'Visual AI:%')
 and not exists(select 1 from public.ootd_cover_jobs j where j.product_id=p.id and j.purpose='catalog_cover' and j.state='published')
 and not exists(select 1 from public.ootd_cover_jobs j where j.product_id=p.id and j.state in ('queued','generating','generated','processing','ready'))
 and not exists(select 1 from public.ootd_cover_jobs saved join storage.objects o on o.bucket_id='fashion-images' and o.name=saved.product_id::text||'/'||saved.id::text||'-1080.webp' where saved.product_id=p.id and saved.product_version=p.updated_at and saved.purpose='catalog_cover' and saved.state='failed')
 and (select count(*) from public.ootd_cover_jobs j where j.product_id=p.id and j.product_version=p.updated_at and j.purpose='catalog_cover' and j.recovery_policy=2)<3
 and coalesce((select case when j.recovery_policy=2 then j.state='failed' and j.error_code in ('fidelity_or_focus_not_confirmed','premium_quality_not_confirmed','source_review_unavailable','verification_http_429','verification_http_503','verification_http_502','provider_timeout','worker_timeout','storage_failed','master_storage_failed','request_uncertain','stale') and j.updated_at<now()-interval '15 minutes'
 else j.state='failed' and j.error_code in ('fidelity_or_focus_not_confirmed','premium_quality_not_confirmed','provider_timeout','worker_timeout','stale','request_uncertain') end
 from public.ootd_cover_jobs j where j.product_id=p.id and j.product_version=p.updated_at and j.purpose='catalog_cover' order by j.created_at desc,j.id desc limit 1),true)
 order by p.first_published_at,p.id limit 1
$function$;

CREATE OR REPLACE FUNCTION public.ootd_cover_tick()
 RETURNS bigint
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare cfg public.ootd_cover_settings%rowtype;j public.ootd_cover_jobs%rowtype;target uuid;new_id uuid;action text;req bigint;
begin
 if not pg_try_advisory_xact_lock(20261202,91) then return null;end if;
 select * into cfg from public.ootd_cover_settings where id for share;
 update public.ootd_cover_jobs set state='failed',error_code='worker_timeout',updated_at=now() where state in ('generating','processing') and updated_at<now()-interval '5 minutes';
 update public.ootd_cover_jobs set state='failed',error_code='automation_disabled',updated_at=now() where automatic and state in ('queued','generated','ready') and (not cfg.enabled or cfg.enabled_since is null or created_at<cfg.enabled_since);
 if exists(select 1 from public.ootd_cover_jobs where state in ('generating','processing')) then return null;end if;
 -- Recover a durable catalog output once, without any paid generation.
 with resume as (
 select x.id from public.ootd_cover_jobs x join public.products p on p.id=x.product_id
 where x.state='failed' and x.purpose='catalog_cover' and x.pipeline_version in ('catalog-square-v5','catalog-square-v6')
 and x.output_width=1080 and x.output_height=1080
 and x.error_code in ('fidelity_or_focus_not_confirmed','premium_quality_not_confirmed','storage_failed','worker_timeout','request_uncertain','media_unavailable','thumbnail_invalid','missing_media','job_write','apply_failed','verification_http_429','verification_http_503','verification_http_502')
 and x.updated_at<now()-interval '3 minutes'
 and not (coalesce(x.verification_result,'{}'::jsonb) ? 'technical_retry')
 and p.status='active' and p.deleted_at is null and p.updated_at=x.product_version
 and x.original_ids=(select array_agg(i.id order by i.position,i.id) from public.product_images i where i.product_id=p.id)
 and (not x.automatic or (cfg.enabled and x.created_at>=cfg.enabled_since))
 and not exists(select 1 from public.ootd_cover_jobs z where z.product_id=p.id and z.state in ('queued','generating','generated','processing','ready'))
 and not exists(select 1 from public.product_images i where i.product_id=p.id and i.alt like 'Visual AI:%')
 and exists(select 1 from storage.objects o where o.bucket_id='fashion-images' and o.name=x.product_id::text||'/'||x.id::text||'-1080.webp')
 order by x.created_at desc,x.id desc limit 1
 )
 update public.ootd_cover_jobs x set state='generated',error_code=null,dispatch_at=null,updated_at=now(),verification_result=coalesce(x.verification_result,'{}'::jsonb)||'{"technical_retry":true}'::jsonb from resume where x.id=resume.id;
 select * into j from public.ootd_cover_jobs where state in ('queued','generated','ready') order by created_at,id limit 1;
 if not found then
  if not cfg.enabled or cfg.enabled_since is null then return null;end if;
  if cfg.recovery_enabled then
   target:=ootd_private.cover_recovery_candidate(cfg.enabled_since);
   if target is null then return null;end if;
  else
  select p.id into target from public.products p where p.deleted_at is null and p.status='active' and p.first_published_at>=cfg.enabled_since
   and (not exists(select 1 from public.ootd_cover_jobs x where x.product_id=p.id) or (
    (select count(*) from public.ootd_cover_jobs x where x.product_id=p.id and x.purpose='catalog_cover' and x.product_version=p.updated_at)=1
    and exists(select 1 from public.ootd_cover_jobs x where x.product_id=p.id and x.purpose='catalog_cover' and x.product_version=p.updated_at and x.automatic and x.state='failed' and x.error_code in ('fidelity_or_focus_not_confirmed','premium_quality_not_confirmed') and x.updated_at<now()-interval '15 minutes')
    and not exists(select 1 from public.ootd_cover_jobs x where x.product_id=p.id and x.state in ('queued','generating','generated','processing','ready'))
   ))
   and not exists(select 1 from public.ootd_cover_jobs saved join storage.objects o on o.bucket_id='fashion-images' and o.name=saved.product_id::text||'/'||saved.id::text||'-1080.webp' where saved.product_id=p.id and saved.product_version=p.updated_at and saved.purpose='catalog_cover' and saved.state='failed')
   and (select count(*) from public.product_images i where i.product_id=p.id) between 1 and 59
   and not exists(select 1 from public.product_images i where i.product_id=p.id and coalesce(i.alt,'') like 'Visual AI:%')
   order by p.first_published_at,p.id limit 1;
   if not found then return null;end if;
  end if;
  new_id:=gen_random_uuid();
  begin perform public.ootd_cover_enqueue(target,new_id); exception when unique_violation or raise_exception then return null;end;
  update public.ootd_cover_jobs set automatic=true,recovery_policy=case when cfg.recovery_enabled then 2 else 0 end where id=new_id returning * into j;
 end if;
 if j.dispatch_at is not null and j.dispatch_at>j.updated_at and j.dispatch_at>now()-interval '3 minutes' then return null;end if;
 action:=case j.state when 'queued' then 'generate' when 'generated' then 'process' else 'apply' end;
 update public.ootd_cover_jobs set dispatch_at=clock_timestamp() where id=j.id;
 select net.http_post(url:='https://iwpnvfoyjxhgaiegnaza.supabase.co/functions/v1/ootd-cover',
 headers:=jsonb_build_object('Content-Type','application/json','apikey','sb_publishable_Ldoe9eBZqqHbVrNh6h2JSg_J9aOCemO','x-ootd-cover-job',j.id::text,'x-ootd-cover-ticket',j.internal_ticket::text),
 body:=jsonb_build_object('action',action),timeout_milliseconds:=120000) into req;
 return req;
end $function$;

CREATE OR REPLACE FUNCTION public.ootd_cover_enqueue(target uuid, job uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare v timestamptz; ids uuid[]; first_id uuid; ai_count integer;
begin
 select updated_at into v from public.products where id=target and deleted_at is null and status='active' for update;
 if not found then raise exception 'product_unavailable';end if;
 select array_agg(i.id order by i.position,i.id),count(*) filter(where exists(select 1 from public.ootd_cover_jobs j where j.id=i.id and j.product_id=target and j.state='published'))
 into ids,ai_count from public.product_images i where i.product_id=target;
 select i.id into first_id from public.product_images i where i.product_id=target and not exists(select 1 from public.ootd_cover_jobs j where j.id=i.id and j.product_id=target and j.state='published') and coalesce(i.alt,'') not like 'Visual AI:%' order by i.position,i.id limit 1;
 if first_id is null or cardinality(ids)-ai_count>=60 or ai_count>1 then raise exception 'gallery_unavailable';end if;
 insert into public.ootd_cover_jobs(id,product_id,product_version,original_ids,source_id) values(job,target,v,ids,first_id);
 return job;
end $function$;

CREATE OR REPLACE FUNCTION public.ootd_cover_apply_catalog(job uuid)
 RETURNS text
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare j public.ootd_cover_jobs%rowtype;p public.products%rowtype;ids uuid[];originals uuid[];prefix text;target uuid;cfg public.ootd_cover_settings%rowtype;
begin
 select product_id into target from public.ootd_cover_jobs where id=job;
 if not found then return 'not_found';end if;
 select * into cfg from public.ootd_cover_settings where id for share;
 select * into p from public.products where id=target for update;
 select * into j from public.ootd_cover_jobs where id=job for update;
 if not found then return 'not_found';end if;
 if j.state='published' then return 'published';end if;
 if j.state<>'ready' or j.fidelity is distinct from 'pass' then return 'not_ready';end if;
 if j.automatic and (not cfg.enabled or cfg.enabled_since is null or j.created_at<cfg.enabled_since) then return 'automation_disabled';end if;
 if p.id is null or p.deleted_at is not null or p.status<>'active' or p.updated_at is distinct from j.product_version then return 'stale';end if;
 select array_agg(id order by position,id) into ids from public.product_images where product_id=p.id;
 select array_agg(i.id order by i.position,i.id) into originals from public.product_images i where i.product_id=p.id and not exists(select 1 from public.ootd_cover_jobs old where old.id=i.id and old.product_id=p.id and old.state='published');
 if ids is distinct from j.original_ids or coalesce(cardinality(originals),0) not between 1 and 59 then return 'stale';end if;
 prefix:=p.id::text||'/'||j.id::text;
 if (select count(*) from storage.objects where bucket_id='fashion-images' and name in (prefix||'-1080.webp',prefix||'-360.webp'))<>2 then return 'missing_media';end if;
 set constraints public.product_images_unique_slot deferred;
 delete from public.product_images i where i.product_id=p.id and not(i.id=any(originals));
 update public.product_images i set position=o.n from unnest(originals) with ordinality o(id,n) where i.product_id=p.id and i.id=o.id;
 insert into public.product_images(id,product_id,url,alt,position) values(j.id,p.id,prefix||'-1080.webp','Visual AI: '||p.name,0);
 update public.products set updated_at=now() where id=p.id;
 update public.ootd_cover_jobs set state='published',updated_at=now() where id=j.id;
 return 'published';
end $function$;
