-- Independent Threads account, scheduling and receipts. No existing Meta settings are changed.
create table public.ootd_threads_connection(
 id boolean primary key default true check(id),secret_id uuid,revision bigint not null default 0,
 state text not null default 'disconnected' check(state in ('disconnected','valid','invalid')),
 account_id text,username text,expires_at timestamptz,checked_at timestamptz,
 enabled boolean not null default false,refresh_ticket uuid,refresh_dispatched_at timestamptz
);
insert into public.ootd_threads_connection(id) values(true);
create table public.ootd_threads_queue(
 id uuid primary key default gen_random_uuid(),slot timestamptz not null unique,
 product_id uuid references public.products(id) on delete set null,product_name text not null,
 affiliate_url text not null,caption text not null check(length(caption) between 1 and 500),
 topic text not null check(length(topic) between 1 and 50),
 content_kind text not null check(content_kind in ('text','photo','multi','reels')),
 media_paths text[] not null default '{}',
 state text not null default 'queued' check(state in ('queued','preparing','sending','published','failed','uncertain','cancelled')),
 ticket uuid unique,dispatched_at timestamptz,updated_at timestamptz not null default now(),
 remote_id text,error_code text,created_at timestamptz not null default now(),
 check((content_kind='text' and cardinality(media_paths)=0) or (content_kind in ('photo','reels') and cardinality(media_paths)=1) or (content_kind='multi' and cardinality(media_paths) between 2 and 10))
);
alter table public.ootd_threads_connection enable row level security;
alter table public.ootd_threads_queue enable row level security;
revoke all on public.ootd_threads_connection,public.ootd_threads_queue from public,anon,authenticated;
grant select,update on public.ootd_threads_connection to service_role;
grant select,insert,update on public.ootd_threads_queue to service_role;
create index ootd_threads_queue_due_idx on public.ootd_threads_queue(state,slot);
create index ootd_threads_queue_product_idx on public.ootd_threads_queue(product_id);
create function public.ootd_threads_store(value text,metadata jsonb,expected bigint) returns boolean language plpgsql security definer set search_path='' as $$
declare c public.ootd_threads_connection%rowtype; sid uuid;
begin
 select * into c from public.ootd_threads_connection where id for update;
 if c.revision<>expected then return false;end if;
 sid:=c.secret_id;
 if value is null then
  if sid is not null then delete from vault.secrets where id=sid;end if;
  update public.ootd_threads_connection set secret_id=null,revision=revision+1,state='disconnected',account_id=null,username=null,expires_at=null,checked_at=now(),enabled=false,refresh_ticket=null where id;
 else
  if metadata->>'username'<>'ootd.web.id' or metadata->>'account_id' !~ '^[0-9]{1,100}$' or coalesce((metadata->>'expires_at')::timestamptz<=now(),true) then return false;end if;
  if sid is null then sid:=vault.create_secret(value,'ootd_threads_credentials','OOTD Threads credentials');else perform vault.update_secret(sid,value);end if;
  update public.ootd_threads_connection set secret_id=sid,revision=revision+1,state='valid',account_id=metadata->>'account_id',username=metadata->>'username',expires_at=(metadata->>'expires_at')::timestamptz,checked_at=now(),refresh_ticket=null where id;
 end if;
 return true;
end $$;
create function public.ootd_threads_secret() returns jsonb language sql security definer set search_path='' as $$
 select jsonb_build_object('value',v.decrypted_secret,'revision',c.revision,'account_id',c.account_id,'expires_at',c.expires_at)
 from public.ootd_threads_connection c join vault.decrypted_secrets v on v.id=c.secret_id where c.id
$$;
create function public.ootd_threads_tick() returns void language plpgsql security definer set search_path='' as $$
declare c public.ootd_threads_connection%rowtype; j public.ootd_threads_queue%rowtype; t uuid;
begin
 if not pg_try_advisory_xact_lock(704481123::bigint) then return;end if;
 update public.ootd_threads_queue set state='uncertain',error_code='send_outcome_unknown',updated_at=now() where state='sending' and updated_at<now()-interval '5 minutes';
 update public.ootd_threads_queue set state='failed',error_code='prepare_timeout',updated_at=now() where state='preparing' and updated_at<now()-interval '5 minutes';
 update public.ootd_threads_queue set state='failed',error_code='window_expired',updated_at=now() where state='queued' and slot<=now()-interval '15 minutes';
 select * into c from public.ootd_threads_connection where id for update;
 if c.state<>'valid' or c.expires_at<=now() then return;end if;
 if c.expires_at<now()+interval '7 days' and (c.refresh_dispatched_at is null or c.refresh_dispatched_at<now()-interval '12 hours') then
  t:=gen_random_uuid();update public.ootd_threads_connection set refresh_ticket=t,refresh_dispatched_at=now() where id;
  perform net.http_post(url:='https://iwpnvfoyjxhgaiegnaza.supabase.co/functions/v1/ootd-social',headers:=jsonb_build_object('Content-Type','application/json','x-ootd-threads-ticket',t::text),body:='{"action":"refresh"}'::jsonb,timeout_milliseconds:=90000);
 end if;
 if not c.enabled then return;end if;
 select * into j from public.ootd_threads_queue where state='queued' and slot<=now() and slot>now()-interval '15 minutes' and (dispatched_at is null or dispatched_at<now()-interval '3 minutes') order by slot limit 1 for update skip locked;
 if not found then return;end if;
 t:=gen_random_uuid();update public.ootd_threads_queue set ticket=t,dispatched_at=now() where id=j.id;
 perform net.http_post(url:='https://iwpnvfoyjxhgaiegnaza.supabase.co/functions/v1/ootd-social',headers:=jsonb_build_object('Content-Type','application/json','x-ootd-threads-ticket',t::text),body:='{"action":"publish"}'::jsonb,timeout_milliseconds:=120000);
end $$;
create function public.ootd_threads_claim(run_ticket uuid) returns jsonb language plpgsql security invoker set search_path='' as $$
declare j public.ootd_threads_queue%rowtype;
begin
 update public.ootd_threads_queue q set state='preparing',updated_at=now() where ticket=run_ticket and state='queued' and dispatched_at>now()-interval '3 minutes' and slot<=now() and slot>now()-interval '15 minutes'
 and exists(select 1 from public.ootd_threads_connection c where c.id and c.enabled and c.state='valid' and c.expires_at>now())
 returning * into j;
 if not found then return null;end if;
 return to_jsonb(j);
end $$;
create function public.ootd_threads_begin(run_ticket uuid,expected bigint) returns boolean language plpgsql security invoker set search_path='' as $$
begin
 perform 1 from public.ootd_threads_connection where id and enabled and state='valid' and expires_at>now() and revision=expected for update;
 if not found then return false;end if;
 update public.ootd_threads_queue q set state='sending',updated_at=now() where ticket=run_ticket and state='preparing' and slot>now()-interval '15 minutes'
 and exists(select 1 from public.products p where p.id=q.product_id and p.status='active' and p.deleted_at is null and p.affiliate_url=q.affiliate_url);
 return found;
end $$;
revoke all on function public.ootd_threads_store(text,jsonb,bigint),public.ootd_threads_secret(),public.ootd_threads_tick(),public.ootd_threads_claim(uuid),public.ootd_threads_begin(uuid,bigint) from public,anon,authenticated,service_role;
grant execute on function public.ootd_threads_store(text,jsonb,bigint),public.ootd_threads_secret(),public.ootd_threads_claim(uuid),public.ootd_threads_begin(uuid,bigint) to service_role;
select cron.schedule('ootd-threads','* * * * *','select public.ootd_threads_tick()');
