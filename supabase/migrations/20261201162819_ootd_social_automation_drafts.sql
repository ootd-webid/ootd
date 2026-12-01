-- Apply using tracked Supabase migration after fixture verification.
create table public.ootd_social_settings (
 id boolean primary key default true check(id),
 enabled boolean not null default false,
 platforms text[] not null default array['facebook_feed','instagram_feed'],
 days integer[] not null default array[1,2,3,4,5,6,7],
 times text[] not null default array['09:00','19:00'],
 caption_mode text not null default 'stored' check(caption_mode in ('stored','catalog')),
 updated_at timestamptz not null default now(),
 check(cardinality(platforms) between 1 and 4 and platforms <@ array['facebook_feed','facebook_reels','instagram_feed','instagram_reels']),
 check(cardinality(days) between 1 and 7 and days <@ array[1,2,3,4,5,6,7]),
 check(cardinality(times) between 1 and 5)
);
insert into public.ootd_social_settings(id) values(true);
create table public.ootd_social_connection (
 id boolean primary key default true check(id),
 secret_id uuid,
 revision bigint not null default 0,
 state text not null default 'disconnected' check(state in ('disconnected','valid','invalid','unknown')),
 page_name text, instagram_username text, expires_at timestamptz, data_expires_at timestamptz, checked_at timestamptz
);
insert into public.ootd_social_connection(id) values(true);
create table public.ootd_social_queue (
 id uuid primary key default gen_random_uuid(),
 platform text not null check(platform in ('facebook_feed','facebook_reels','instagram_feed','instagram_reels')),
 slot timestamptz not null,
 product_id uuid references public.products(id) on delete set null,
 product_name text not null,
 caption text not null,
 affiliate_url text not null,
 state text not null default 'draft' check(state in ('draft','skipped')),
 created_at timestamptz not null default now(),
 unique(platform,slot)
);
create table public.ootd_social_events (
 id bigint generated always as identity primary key,
 event text not null check(event in ('token_saved','token_checked','disconnected','schedule_saved','draft_created','draft_skipped')),
 created_at timestamptz not null default now()
);
alter table public.ootd_social_settings enable row level security;
alter table public.ootd_social_connection enable row level security;
alter table public.ootd_social_queue enable row level security;
alter table public.ootd_social_events enable row level security;
revoke all on public.ootd_social_settings,public.ootd_social_connection,public.ootd_social_queue,public.ootd_social_events from public,anon,authenticated;
grant select,update on public.ootd_social_settings,public.ootd_social_connection,public.ootd_social_queue to service_role;
grant select,insert on public.ootd_social_events to service_role;
grant usage,select on sequence public.ootd_social_events_id_seq to service_role;
create index ootd_social_queue_product_idx on public.ootd_social_queue(product_id,platform,slot desc);
-- Only the trusted Edge Function may call these RPCs. Never grant the client access to the Vault or secret ID.
create function ootd_private.social_store_secret(value text, metadata jsonb) returns void language plpgsql security definer set search_path='' as $$
declare sid uuid;
begin
 select secret_id into sid from public.ootd_social_connection where id=true for update;
 if value is null then
  if sid is not null then delete from vault.secrets where id=sid;end if;
  update public.ootd_social_connection set secret_id=null,revision=revision+1,state='disconnected',page_name=null,instagram_username=null,expires_at=null,data_expires_at=null,checked_at=now() where id=true;
 else
  if length(value)>20000 then raise exception 'Credential too long';end if;
  if sid is null then sid:=vault.create_secret(value,'ootd_social_meta_credentials','OOTD social automation');else perform vault.update_secret(sid,value);end if;
  update public.ootd_social_connection set secret_id=sid,revision=revision+1,state='valid',page_name=metadata->>'page_name',instagram_username=metadata->>'instagram_username',expires_at=(metadata->>'expires_at')::timestamptz,data_expires_at=(metadata->>'data_expires_at')::timestamptz,checked_at=now() where id=true;
 end if;
end $$;
create function ootd_private.social_read_secret() returns jsonb language sql security definer set search_path='' as $$
 select jsonb_build_object('value',v.decrypted_secret,'revision',c.revision) from public.ootd_social_connection c join vault.decrypted_secrets v on v.id=c.secret_id where c.id=true
$$;
revoke all on function ootd_private.social_store_secret(text,jsonb),ootd_private.social_read_secret() from public,anon,authenticated;
grant execute on function ootd_private.social_store_secret(text,jsonb),ootd_private.social_read_secret() to service_role;
create function public.ootd_social_store_secret(value text, metadata jsonb) returns void language sql security invoker set search_path='' as $$ select ootd_private.social_store_secret(value,metadata) $$;
create function public.ootd_social_read_secret() returns jsonb language sql security invoker set search_path='' as $$ select ootd_private.social_read_secret() $$;
revoke all on function public.ootd_social_store_secret(text,jsonb),public.ootd_social_read_secret() from public,anon,authenticated;
grant execute on function public.ootd_social_store_secret(text,jsonb),public.ootd_social_read_secret() to service_role;
-- Draft scheduling only. No Meta HTTP call or automatic publication in this release.
create function ootd_private.social_schedule_drafts() returns void language plpgsql security invoker set search_path='' as $$
declare cfg public.ootd_social_settings%rowtype; local_slot timestamp; utc_slot timestamptz; target text; picked record; saved_caption text; n integer;
begin
 if not pg_try_advisory_xact_lock(704481122::bigint) then return;end if;
 select * into cfg from public.ootd_social_settings where id=true;
 if not cfg.enabled then return;end if;
 local_slot:=date_trunc('minute',now() at time zone 'Asia/Jakarta');
 if not(extract(isodow from local_slot)::integer=any(cfg.days)) or not(to_char(local_slot,'HH24:MI')=any(cfg.times)) then return;end if;
 utc_slot:=local_slot at time zone 'Asia/Jakarta';
 foreach target in array cfg.platforms loop
  if exists(select 1 from public.ootd_social_queue q where q.platform=target and q.slot=utc_slot) then continue;end if;
  select p.id,p.name,p.note,p.affiliate_url into picked from public.products p
   where p.status='active' and p.deleted_at is null and length(coalesce(p.affiliate_url,''))>0
   and (case when target like '%reels' then p.video_path is not null else exists(select 1 from public.product_images i where i.product_id=p.id) end)
   and not exists(select 1 from public.ootd_social_queue q where q.product_id=p.id and q.platform=target and q.slot>utc_slot-interval '24 hours')
   order by (select max(q.slot) from public.ootd_social_queue q where q.product_id=p.id and q.platform=target) asc nulls first,p.created_at,p.id limit 1;
  if not found then continue;end if;
  saved_caption:=null;
  if cfg.caption_mode='stored' then
   select h.caption into saved_caption from public.ootd_caption_history h where h.product_id=picked.id and h.platform=split_part(target,'_',1) order by h.created_at desc limit 1;
  end if;
  insert into public.ootd_social_queue(platform,slot,product_id,product_name,caption,affiliate_url)
   values(target,utc_slot,picked.id,picked.name,case when coalesce(saved_caption,'') ilike '%#afiliasi%' then saved_caption else coalesce(nullif(saved_caption,''),picked.name||E'\n'||coalesce(picked.note,''))||E'\n\n#afiliasi' end,picked.affiliate_url)
   on conflict(platform,slot) do nothing;
  get diagnostics n=row_count;
  if n>0 then insert into public.ootd_social_events(event) values('draft_created');end if;
 end loop;
end $$;
revoke all on function ootd_private.social_schedule_drafts() from public,anon,authenticated,service_role;
select cron.schedule('ootd-social-drafts','* * * * *','select ootd_private.social_schedule_drafts()');
