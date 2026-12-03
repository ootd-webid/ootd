
create table public.ootd_cover_settings (
 id boolean primary key default true check(id),
 enabled boolean not null default false,
 enabled_since timestamptz,
 updated_at timestamptz not null default now(),
 style text not null default 'soft_luxury' check(style='soft_luxury')
);
alter table public.ootd_cover_settings enable row level security;
revoke all on public.ootd_cover_settings from public,anon,authenticated;
grant select,update on public.ootd_cover_settings to service_role;
insert into public.ootd_cover_settings(id) values(true);
alter table public.ootd_cover_jobs add column automatic boolean not null default false,
 add column dispatch_at timestamptz, add column internal_ticket uuid not null default gen_random_uuid(),
 add column verification_usage jsonb;
create index ootd_cover_history_idx on public.ootd_cover_jobs(created_at desc);
create function public.ootd_cover_configure(active boolean, expected timestamptz) returns boolean
language plpgsql security invoker set search_path='' as $$
begin
 update public.ootd_cover_settings set enabled=active,enabled_since=case when active and not enabled then now() when active then enabled_since else null end,updated_at=clock_timestamp()
 where id and updated_at=expected;
 return found;
end $$;
create or replace function public.ootd_cover_enqueue(target uuid,job uuid) returns uuid language plpgsql security invoker set search_path='' as $$
declare v timestamptz; ids uuid[]; first_id uuid; ai_count integer;
begin
 select updated_at into v from public.products where id=target and deleted_at is null and status='active' for update;
 if not found then raise exception 'product_unavailable';end if;
 select array_agg(i.id order by i.position,i.id),count(*) filter(where exists(select 1 from public.ootd_cover_jobs j where j.id=i.id and j.product_id=target and j.state='published'))
 into ids,ai_count from public.product_images i where i.product_id=target;
 select i.id into first_id from public.product_images i where i.product_id=target and not exists(select 1 from public.ootd_cover_jobs j where j.id=i.id and j.product_id=target and j.state='published') and coalesce(i.alt,'') not like 'Visual AI:%' order by i.position,i.id limit 1;
 if first_id is null or cardinality(ids)-ai_count>=10 or ai_count>1 then raise exception 'gallery_unavailable';end if;
 insert into public.ootd_cover_jobs(id,product_id,product_version,original_ids,source_id) values(job,target,v,ids,first_id);
 return job;
end $$;
create or replace function public.ootd_cover_apply(job uuid) returns text language plpgsql security invoker set search_path='' as $$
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
 if ids is distinct from j.original_ids or coalesce(cardinality(originals),0) not between 1 and 9 then return 'stale';end if;
 prefix:=p.id::text||'/'||j.id::text;
 if (select count(*) from storage.objects where bucket_id='fashion-images' and name in (prefix||'-1080.webp',prefix||'-360.webp'))<>2 then return 'missing_media';end if;
 set constraints public.product_images_unique_slot deferred;
 delete from public.product_images i where i.product_id=p.id and not(i.id=any(originals));
 update public.product_images i set position=o.n from unnest(originals) with ordinality o(id,n) where i.product_id=p.id and i.id=o.id;
 insert into public.product_images(id,product_id,url,alt,position) values(j.id,p.id,prefix||'-1080.webp','Visual AI: '||p.name,0);
 update public.products set updated_at=now() where id=p.id;
 update public.ootd_cover_jobs set state='published',updated_at=now() where id=j.id;
 return 'published';
end $$;
create function public.ootd_cover_restore(target uuid) returns text language plpgsql security invoker set search_path='' as $$
declare ids uuid[];removed integer;
begin
 perform 1 from public.products where id=target and deleted_at is null for update;
 if not found then return 'not_found';end if;
 if exists(select 1 from public.ootd_cover_jobs where product_id=target and state in ('queued','generating','generated','processing','ready')) then return 'busy';end if;
 select array_agg(i.id order by i.position,i.id) into ids from public.product_images i where i.product_id=target and not exists(select 1 from public.ootd_cover_jobs j where j.id=i.id and j.product_id=target and j.state='published');
 if coalesce(cardinality(ids),0)=0 then return 'no_original';end if;
 set constraints public.product_images_unique_slot deferred;
 delete from public.product_images i where i.product_id=target and not(i.id=any(ids));
 get diagnostics removed=row_count;
 if removed=0 then return 'unchanged';end if;
 update public.product_images i set position=o.n-1 from unnest(ids) with ordinality o(id,n) where i.product_id=target and i.id=o.id;
 update public.products set updated_at=now() where id=target;
 return 'restored';
end $$;
create function public.ootd_cover_tick() returns bigint language plpgsql security invoker set search_path='' as $$
declare cfg public.ootd_cover_settings%rowtype;j public.ootd_cover_jobs%rowtype;target uuid;new_id uuid;action text;req bigint;
begin
 if not pg_try_advisory_xact_lock(20261202,91) then return null;end if;
 select * into cfg from public.ootd_cover_settings where id for share;
 update public.ootd_cover_jobs set state='failed',error_code='worker_timeout',updated_at=now() where state in ('generating','processing') and updated_at<now()-interval '5 minutes';
 update public.ootd_cover_jobs set state='failed',error_code='automation_disabled',updated_at=now() where automatic and state in ('queued','generated','ready') and (not cfg.enabled or cfg.enabled_since is null or created_at<cfg.enabled_since);
 if exists(select 1 from public.ootd_cover_jobs where state in ('generating','processing')) then return null;end if;
 select * into j from public.ootd_cover_jobs where state in ('queued','generated','ready') order by created_at,id limit 1;
 if not found then
  if not cfg.enabled or cfg.enabled_since is null then return null;end if;
  select p.id into target from public.products p where p.deleted_at is null and p.status='active' and p.first_published_at>=cfg.enabled_since
   and not exists(select 1 from public.ootd_cover_jobs x where x.product_id=p.id)
   and (select count(*) from public.product_images i where i.product_id=p.id) between 1 and 9
   and not exists(select 1 from public.product_images i where i.product_id=p.id and coalesce(i.alt,'') like 'Visual AI:%')
   order by p.first_published_at,p.id limit 1;
  if not found then return null;end if;
  new_id:=gen_random_uuid();
  begin perform public.ootd_cover_enqueue(target,new_id); exception when unique_violation or raise_exception then return null;end;
  update public.ootd_cover_jobs set automatic=true where id=new_id returning * into j;
 end if;
 if j.dispatch_at is not null and j.dispatch_at>j.updated_at and j.dispatch_at>now()-interval '3 minutes' then return null;end if;
 action:=case j.state when 'queued' then 'generate' when 'generated' then 'process' else 'apply' end;
 update public.ootd_cover_jobs set dispatch_at=clock_timestamp() where id=j.id;
 select net.http_post(url:='https://iwpnvfoyjxhgaiegnaza.supabase.co/functions/v1/ootd-cover',
 headers:=jsonb_build_object('Content-Type','application/json','apikey','sb_publishable_Ldoe9eBZqqHbVrNh6h2JSg_J9aOCemO','x-ootd-cover-job',j.id::text,'x-ootd-cover-ticket',j.internal_ticket::text),
 body:=jsonb_build_object('action',action),timeout_milliseconds:=120000) into req;
 return req;
end $$;
revoke all on function public.ootd_cover_configure(boolean,timestamptz),public.ootd_cover_restore(uuid) from public,anon,authenticated;
grant execute on function public.ootd_cover_configure(boolean,timestamptz),public.ootd_cover_restore(uuid) to service_role;
revoke all on function public.ootd_cover_tick() from public,anon,authenticated,service_role;
