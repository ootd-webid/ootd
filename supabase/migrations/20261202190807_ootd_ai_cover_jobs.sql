
create table public.ootd_cover_jobs (
 id uuid primary key,
 product_id uuid not null references public.products(id) on delete cascade,
 product_version timestamptz not null,
 original_ids uuid[] not null,
 source_id uuid not null,
 state text not null default 'queued' check(state in ('queued','generating','generated','processing','ready','published','failed')),
 model text not null default 'gpt-image-2.6-flare',
 fidelity text,
 error_code text,
 usage jsonb,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create unique index ootd_cover_one_pending on public.ootd_cover_jobs(product_id) where state in ('queued','generating','generated','processing','ready');
alter table public.ootd_cover_jobs enable row level security;
revoke all on public.ootd_cover_jobs from public,anon,authenticated;
grant select,insert,update,delete on public.ootd_cover_jobs to service_role;
create function public.ootd_cover_enqueue(target uuid,job uuid) returns uuid language plpgsql security invoker set search_path='' as $$
declare v timestamptz; ids uuid[]; first_id uuid; has_ai boolean;
begin
 select updated_at into v from public.products where id=target and deleted_at is null and status='active' for update;
 if not found then raise exception 'product_unavailable';end if;
 select array_agg(id order by position,id),bool_or(coalesce(alt,'') like 'Visual AI:%') into ids,has_ai from public.product_images where product_id=target;
 if coalesce(cardinality(ids),0)=0 or cardinality(ids)>=10 or coalesce(has_ai,false) then raise exception 'gallery_unavailable';end if;
 first_id:=ids[1];
 insert into public.ootd_cover_jobs(id,product_id,product_version,original_ids,source_id) values(job,target,v,ids,first_id);
 return job;
end $$;
revoke all on function public.ootd_cover_enqueue(uuid,uuid) from public,anon,authenticated;
grant execute on function public.ootd_cover_enqueue(uuid,uuid) to service_role;
create function public.ootd_cover_apply(job uuid) returns text language plpgsql security invoker set search_path='' as $$
declare j public.ootd_cover_jobs%rowtype; p public.products%rowtype; ids uuid[]; prefix text;
begin
 select * into j from public.ootd_cover_jobs where id=job for update;
 if not found then return 'not_found';end if;
 if j.state='published' then return 'published';end if;
 if j.state<>'ready' or j.fidelity is distinct from 'pass' then return 'not_ready';end if;
 select * into p from public.products where id=j.product_id for update;
 if not found or p.deleted_at is not null or p.status<>'active' or p.updated_at is distinct from j.product_version then return 'stale';end if;
 select array_agg(id order by position,id) into ids from public.product_images where product_id=p.id;
 if ids is distinct from j.original_ids or cardinality(ids)>=10 then return 'stale';end if;
 prefix:=p.id::text||'/'||j.id::text;
 if (select count(*) from storage.objects where bucket_id='fashion-images' and name in (prefix||'-1080.webp',prefix||'-360.webp'))<>2 then return 'missing_media';end if;
 set constraints public.product_images_unique_slot deferred;
 update public.product_images i set position=o.n from unnest(ids) with ordinality o(id,n) where i.product_id=p.id and i.id=o.id;
 insert into public.product_images(id,product_id,url,alt,position) values(j.id,p.id,prefix||'-1080.webp','Visual AI: '||p.name,0);
 update public.products set updated_at=now() where id=p.id;
 update public.ootd_cover_jobs set state='published',updated_at=now() where id=j.id;
 return 'published';
end $$;
revoke all on function public.ootd_cover_apply(uuid) from public,anon,authenticated;
grant execute on function public.ootd_cover_apply(uuid) to service_role;
