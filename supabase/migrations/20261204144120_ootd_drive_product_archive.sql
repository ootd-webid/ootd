
-- Service-only archive ledger and revision-aware product queue.
create table public.ootd_drive_queue(
 product_id uuid primary key references public.products(id) on delete cascade,
 revision bigint not null default 1, synced_revision bigint not null default 0,
 next_at timestamptz not null default now(), lease uuid, lease_until timestamptz,
 attempts integer not null default 0, last_error text, last_synced_at timestamptz
);
create table public.ootd_drive_objects(
 archive_key text primary key, drive_id text not null unique, product_id uuid,
 quality text, source_bucket text, source_path text, source_object_id uuid,
 sha256 text, bytes bigint, mime text, verified_at timestamptz
);
create index ootd_drive_objects_product on public.ootd_drive_objects(product_id);
create table public.ootd_drive_dispatch(id boolean primary key default true check(id), ticket uuid, expires_at timestamptz, started boolean not null default false, purge_verified_masters boolean not null default false);
insert into public.ootd_drive_dispatch(id) values(true);
alter table public.ootd_drive_queue enable row level security;
alter table public.ootd_drive_objects enable row level security;
alter table public.ootd_drive_dispatch enable row level security;
revoke all on public.ootd_drive_queue,public.ootd_drive_objects,public.ootd_drive_dispatch from public,anon,authenticated;
grant select,insert,update,delete on public.ootd_drive_queue,public.ootd_drive_objects,public.ootd_drive_dispatch to service_role;

create function ootd_private.drive_enqueue() returns trigger language plpgsql security definer set search_path='' as $$
declare target uuid;
begin
 if tg_table_name='products' then target:=new.id;
 elsif tg_table_name='product_images' then target:=case when tg_op='DELETE' then old.product_id else new.product_id end;
 else
  insert into public.ootd_drive_queue(product_id) select id from public.products where category_id=new.id
  on conflict(product_id) do update set revision=ootd_drive_queue.revision+1,next_at=now(),attempts=0,last_error=null;
  return new;
 end if;
 insert into public.ootd_drive_queue(product_id) select id from public.products where id=target
 on conflict(product_id) do update set revision=ootd_drive_queue.revision+1,next_at=now(),attempts=0,last_error=null;
 return case when tg_op='DELETE' then old else new end;
end $$;
revoke all on function ootd_private.drive_enqueue() from public,anon,authenticated;
create trigger ootd_drive_product after insert or update on public.products for each row execute function ootd_private.drive_enqueue();
create trigger ootd_drive_image after insert or update or delete on public.product_images for each row execute function ootd_private.drive_enqueue();
create trigger ootd_drive_category after update on public.categories for each row execute function ootd_private.drive_enqueue();
insert into public.ootd_drive_queue(product_id) select id from public.products on conflict do nothing;

create function public.ootd_drive_claim(provided uuid) returns jsonb language plpgsql security invoker set search_path='' as $$
declare q public.ootd_drive_queue%rowtype;
begin
 update public.ootd_drive_dispatch set started=true where id and ticket=provided and expires_at>now() and not started;
 if not found then return null;end if;
 select * into q from public.ootd_drive_queue where next_at<=now() and (lease_until is null or lease_until<=now()) order by (synced_revision=revision),next_at,product_id for update skip locked limit 1;
 if not found then update public.ootd_drive_dispatch set expires_at=now() where id and ticket=provided;return null;end if;
 update public.ootd_drive_queue set lease=provided,lease_until=now()+interval '3 minutes' where product_id=q.product_id;
 return jsonb_build_object('product_id',q.product_id,'revision',q.revision);
end $$;

create function public.ootd_drive_finish(provided uuid,target uuid,processed_revision bigint,complete boolean,problem text default null) returns void language plpgsql security invoker set search_path='' as $$
begin
 update public.ootd_drive_queue set lease=null,lease_until=null,
 synced_revision=case when complete then greatest(synced_revision,processed_revision) else synced_revision end,
 last_synced_at=case when complete then now() else last_synced_at end,
 attempts=case when problem is null or revision<>processed_revision then 0 else attempts+1 end,
 last_error=case when revision<>processed_revision then null else left(problem,100) end,
 next_at=case when revision<>processed_revision then now() when problem is not null then now()+make_interval(mins=>least(60,2^(least(attempts,5)))) when complete then now()+interval '6 hours' else now() end
 where product_id=target and lease=provided;
 update public.ootd_drive_dispatch set expires_at=now() where id and ticket=provided;
end $$;

-- Current media is archived from exact immutable keys. Masters take priority over derivatives.
-- Detached staging masters are also included, so removal from the catalogue does not erase the archive.
create function public.ootd_drive_snapshot(target uuid) returns jsonb language sql stable security invoker set search_path='' as $$
with product as(select * from public.products where id=target),
 photos as(select i.id::text as asset_id,'photo'::text as kind,
  case when coalesce(to_jsonb(i)->>'alt','') like 'Visual AI:%' or exists(select 1 from public.ootd_cover_jobs j where j.id=i.id) then 'Foto AI' else 'Foto Original' end as folder,
  i.url as web_path, 'fashion-images'::text as web_bucket
  from public.product_images i where i.product_id=target and i.url=target::text||'/'||i.id::text||'-1080.webp'),
 videos as(select regexp_replace(split_part(v,'/',2),'\.(mp4|webm)$','') as asset_id,'video'::text as kind,'Video Original'::text as folder,v as web_path,'product-videos'::text as web_bucket
  from product p cross join lateral unnest(coalesce(p.video_paths,case when p.video_path is null then '{}'::text[] else array[p.video_path] end)) v
  where v~('^'||target::text||'/[0-9a-f-]{36}\.(mp4|webm)$')),
 refs as(select * from photos union all select * from videos),
 sources as(select r.asset_id,r.kind,r.folder,r.web_path,r.web_bucket,
  coalesce(m.bucket_id,w.bucket_id) as source_bucket,coalesce(m.name,w.name) as source_path,coalesce(m.id,w.id) as source_object_id,
  coalesce(m.metadata,w.metadata) as metadata,case when m.id is not null then 'original' else 'best_available' end as quality
  from refs r left join storage.objects m on m.bucket_id='ootd-media-masters' and m.name=target::text||'/'||r.asset_id||'-'||r.kind||'-master'
  left join storage.objects w on w.bucket_id=r.web_bucket and w.name=r.web_path
 ),
 detached as(select substring(split_part(m.name,'/',2) from 1 for 36) as asset_id,
  case when m.name like '%-video-master' then 'video' else 'photo' end as kind,
  case when m.name like '%-video-master' then 'Video Original' when exists(select 1 from public.ootd_cover_jobs j where j.product_id=target and j.id::text=substring(split_part(m.name,'/',2) from 1 for 36)) then 'Foto AI - Review' else 'Foto Original' end as folder,
  null::text as web_path,null::text as web_bucket,m.bucket_id as source_bucket,m.name as source_path,m.id as source_object_id,m.metadata,'original'::text as quality
  from storage.objects m where m.bucket_id='ootd-media-masters'
  and m.name~('^'||target::text||'/[0-9a-f-]{36}-(photo|video)-master$')
  and not exists(select 1 from refs r where m.name=target::text||'/'||r.asset_id||'-'||r.kind||'-master')),
 all_sources as(select * from sources union all select * from detached)
select jsonb_build_object('product',to_jsonb(p),'category',(select to_jsonb(c) from public.categories c where c.id=(to_jsonb(p)->>'category_id')::uuid),
 'photos',coalesce((select jsonb_agg(to_jsonb(i) order by i.position,i.id) from public.product_images i where i.product_id=target),'[]'::jsonb),
 'assets',coalesce((select jsonb_agg(to_jsonb(s) order by s.kind,s.asset_id) from all_sources s),'[]'::jsonb)) from product p
$$;

create function public.ootd_drive_tick() returns bigint language plpgsql security invoker set search_path='' as $$
declare t uuid:=gen_random_uuid();request_id bigint;
begin
 if not pg_try_advisory_xact_lock(20261204,218) then return null;end if;
 if exists(select 1 from public.ootd_drive_dispatch where id and expires_at>now()) then return null;end if;
 if not exists(select 1 from public.ootd_drive_queue where next_at<=now() and (lease_until is null or lease_until<=now())) then return null;end if;
 update public.ootd_drive_dispatch set ticket=t,expires_at=now()+interval '3 minutes',started=false where id;
 select net.http_post(url:='https://iwpnvfoyjxhgaiegnaza.supabase.co/functions/v1/ootd-drive-archive',headers:=jsonb_build_object('Content-Type','application/json','x-ootd-drive-ticket',t::text),body:='{}'::jsonb,timeout_milliseconds:=120000) into request_id;
 return request_id;
end $$;
revoke all on function public.ootd_drive_claim(uuid),public.ootd_drive_finish(uuid,uuid,bigint,boolean,text),public.ootd_drive_snapshot(uuid),public.ootd_drive_tick() from public,anon,authenticated;
grant execute on function public.ootd_drive_claim(uuid),public.ootd_drive_finish(uuid,uuid,bigint,boolean,text),public.ootd_drive_snapshot(uuid),public.ootd_drive_tick() to service_role;
-- Only activate scheduler on actual hosted project; isolated tests have no cron extension.
do $$ begin
 if exists(select 1 from pg_extension where extname='pg_cron') and exists(select 1 from pg_extension where extname='pg_net') then
  perform cron.schedule('ootd-drive-archive','* * * * *','select public.ootd_drive_tick()');
 end if;
end $$;

