create schema if not exists ootd_private;
revoke all on schema ootd_private from public, anon, authenticated;
grant usage on schema ootd_private to service_role;
create table ootd_private.login_attempts (
  key_hash text primary key check(key_hash ~ '^[a-f0-9]{64}$'),
  attempts timestamptz[] not null default '{}',
  updated_at timestamptz not null default now()
);
alter table ootd_private.login_attempts enable row level security;
revoke all on ootd_private.login_attempts from public, anon, authenticated;
grant select, insert, update, delete on ootd_private.login_attempts to service_role;
create index login_attempts_updated_idx on ootd_private.login_attempts(updated_at);
create function public.reserve_admin_login(p_key_hash text) returns boolean
language plpgsql security invoker set search_path = '' as $$
declare recent timestamptz[]; t timestamptz;
begin
 if p_key_hash is null or p_key_hash !~ '^[a-f0-9]{64}$' then return false; end if;
 insert into ootd_private.login_attempts(key_hash) values(p_key_hash) on conflict do nothing;
 select attempts into recent from ootd_private.login_attempts where key_hash=p_key_hash for update;
 t := clock_timestamp();
 select coalesce(array_agg(a), '{}'::timestamptz[]) into recent from unnest(recent) a where a > t - interval '15 minutes';
 if cardinality(recent)>=5 then return false; end if;
 update ootd_private.login_attempts set attempts=array_append(recent,t),updated_at=t where key_hash=p_key_hash;
 return true;
end; $$;
revoke all on function public.reserve_admin_login(text) from public, anon, authenticated;
grant execute on function public.reserve_admin_login(text) to service_role;
