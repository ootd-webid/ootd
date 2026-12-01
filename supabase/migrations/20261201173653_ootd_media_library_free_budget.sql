-- Backwards compatible media library. Existing video_path remains the first item for older clients.
alter table public.product_images drop constraint product_images_six_slots;
alter table public.product_images add constraint product_images_ten_slots check(position < 10);
alter table public.products add column video_paths text[] not null default '{}';
create function public.ootd_valid_video_paths(product uuid,paths text[]) returns boolean language sql immutable set search_path='' as $$
select cardinality(paths)<=3 and not exists(select 1 from unnest(paths) v where v is null or v !~ ('^'||product::text||'/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.](mp4|webm)$')) and cardinality(paths)=(select count(distinct v) from unnest(paths) v)
$$;
update public.products set video_paths=array[video_path] where video_path is not null;
alter table public.products add constraint products_video_paths_valid check(public.ootd_valid_video_paths(id,video_paths));
create function ootd_private.sync_video_paths() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if tg_op='INSERT' then
   if cardinality(new.video_paths)=0 and new.video_path is not null then new.video_paths:=array[new.video_path];end if;
 elsif new.video_paths is not distinct from old.video_paths and new.video_path is distinct from old.video_path then
   if new.video_path is null then new.video_paths:=array[]::text[];
   else new.video_paths:=array[new.video_path]||array(select v from unnest(old.video_paths) v where v<>new.video_path limit 2);end if;
 end if;
 new.video_path:=new.video_paths[1];return new;
end $$;
revoke all on function ootd_private.sync_video_paths() from public,anon,authenticated;
create trigger ootd_video_paths_sync before insert or update of video_path,video_paths on public.products for each row execute function ootd_private.sync_video_paths();
grant select(video_paths) on public.products to anon,authenticated;
grant insert(video_paths),update(video_paths) on public.products to authenticated;
grant select(video_paths),insert(video_paths),update(video_paths) on public.products to service_role;
alter policy product_video_view on storage.objects using(bucket_id='product-videos' and exists(select 1 from public.products p where storage.objects.name=any(p.video_paths) and p.status in ('active','soldout') and p.deleted_at is null));
-- A coarse global quota shared by existing caption/classification/market requests. No paid features are enabled.
create table public.ootd_ai_global_budget(id boolean primary key default true check(id),day date not null,daily_count integer not null default 0,minute_start timestamptz not null,minute_count integer not null default 0,blocked_until timestamptz not null default '-infinity');
insert into public.ootd_ai_global_budget(id,day,minute_start) values(true,(now() at time zone 'America/Los_Angeles')::date,date_trunc('minute',now()));
alter table public.ootd_ai_global_budget enable row level security;
revoke all on public.ootd_ai_global_budget from public,anon,authenticated;
grant select,update on public.ootd_ai_global_budget to service_role;
create function public.ootd_ai_take_global() returns boolean language plpgsql security invoker set search_path='' as $$
declare granted boolean;
begin
 update public.ootd_ai_global_budget b set day=(now() at time zone 'America/Los_Angeles')::date,daily_count=case when b.day=(now() at time zone 'America/Los_Angeles')::date then b.daily_count+1 else 1 end,minute_start=date_trunc('minute',now()),minute_count=case when b.minute_start=date_trunc('minute',now()) then b.minute_count+1 else 1 end
 where b.id=true and b.blocked_until<=now() and (b.day<>(now() at time zone 'America/Los_Angeles')::date or b.daily_count<20) and (b.minute_start<>date_trunc('minute',now()) or b.minute_count<2) returning true into granted;
 return coalesce(granted,false);
end $$;
revoke all on function public.ootd_ai_take_global() from public,anon,authenticated;
grant execute on function public.ootd_ai_take_global() to service_role;
-- Only authenticated active Studio members may read aggregate storage usage; no object names exposed.
create function ootd_private.media_usage() returns bigint language plpgsql security definer set search_path='' as $$
begin
 if not public.ootd_studio_access() then raise exception 'Access denied' using errcode='42501';end if;
 return (select coalesce(sum(case when metadata->>'size' ~ '^[0-9]+$' then (metadata->>'size')::bigint else 0 end),0)::bigint from storage.objects);
end $$;
revoke all on function ootd_private.media_usage() from public,anon,authenticated;
grant execute on function ootd_private.media_usage() to authenticated;
create function public.ootd_media_usage() returns bigint language sql security invoker set search_path='' as $$ select ootd_private.media_usage() $$;
revoke all on function public.ootd_media_usage() from public,anon,authenticated;
grant execute on function public.ootd_media_usage() to authenticated;

create table public.ootd_visual_cache (
 fingerprint text primary key check(fingerprint ~ '^[0-9a-f]{64}$'),
 state text not null check(state in ('checking','ready','failed')),
 attempt uuid not null, retry_after timestamptz not null,
 result jsonb, updated_at timestamptz not null default now()
);
alter table public.ootd_visual_cache enable row level security;
revoke all on public.ootd_visual_cache from public,anon,authenticated;
grant select,insert,update on public.ootd_visual_cache to service_role;
create function public.ootd_visual_claim(target text,claim_id uuid) returns boolean language plpgsql security invoker set search_path='' as $$
declare accepted boolean;
begin
 insert into public.ootd_visual_cache as c(fingerprint,state,attempt,retry_after)
 values(target,'checking',claim_id,now()+interval '5 minutes')
 on conflict(fingerprint) do update set state='checking',attempt=excluded.attempt,retry_after=excluded.retry_after,updated_at=now()
 where c.state<>'ready' and c.retry_after<=now() returning true into accepted;
 return coalesce(accepted,false);
end $$;
revoke all on function public.ootd_visual_claim(text,uuid) from public,anon,authenticated;
grant execute on function public.ootd_visual_claim(text,uuid) to service_role;
