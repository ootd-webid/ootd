-- Additive OAuth app configuration; never rotate an active publication credential here.
create table public.ootd_social_oauth_config(
 provider text primary key check(provider in ('meta','threads')),
 secret_id uuid,
 login_config_id text check(login_config_id is null or login_config_id ~ '^[0-9]{1,100}$'),
 revision bigint not null default 0,
 verified_at timestamptz
);
insert into public.ootd_social_oauth_config(provider) values('meta'),('threads');
alter table public.ootd_social_oauth_config enable row level security;
revoke all on public.ootd_social_oauth_config from public,anon,authenticated,service_role;
grant select on public.ootd_social_oauth_config to service_role;
alter table public.ootd_social_oauth_states add column config_revision bigint;
-- Private Vault functions; public wrappers remain invoker and service-only.
create function ootd_private.oauth_config_read(p_provider text) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('revision',c.revision,'login_config_id',c.login_config_id,'verified_at',c.verified_at,'app_secret',v.decrypted_secret)
 from public.ootd_social_oauth_config c left join vault.decrypted_secrets v on v.id=c.secret_id where c.provider=p_provider
$$;
create function ootd_private.oauth_config_save(p_provider text,p_secret text,p_login_config_id text,p_expected bigint)
returns boolean language plpgsql security definer set search_path='' as $$
declare c public.ootd_social_oauth_config%rowtype; sid uuid;
begin
 if p_provider is null or p_provider not in ('meta','threads') or p_secret is null or p_secret !~ '^[a-fA-F0-9]{32}$' or p_expected is null or (p_provider='threads' and p_login_config_id is not null) or (p_login_config_id is not null and p_login_config_id !~ '^[0-9]{1,100}$') then return false;end if;
 select * into c from public.ootd_social_oauth_config where provider=p_provider for update;
 if not found or c.revision<>p_expected then return false;end if;
 sid:=c.secret_id;
 if sid is null then sid:=vault.create_secret(p_secret,'ootd_oauth_app_'||p_provider,'OAuth app configuration');else perform vault.update_secret(sid,p_secret);end if;
 update public.ootd_social_oauth_config set secret_id=sid,login_config_id=p_login_config_id,revision=revision+1,verified_at=now() where provider=p_provider;
 return true;
end $$;
create function public.ootd_oauth_config_read(p_provider text) returns jsonb language sql security invoker set search_path='' as $$select ootd_private.oauth_config_read(p_provider)$$;
create function public.ootd_oauth_config_save(p_provider text,p_secret text,p_login_config_id text,p_expected bigint) returns boolean language sql security invoker set search_path='' as $$select ootd_private.oauth_config_save(p_provider,p_secret,p_login_config_id,p_expected)$$;
-- Lock config revision at initiation; no OAuth state can survive a configuration change.
create function public.ootd_oauth_begin(p_provider text,p_owner uuid,p_session_hash text,p_state_hash text,p_config_revision bigint)
returns boolean language plpgsql security invoker set search_path='' as $$
begin
 perform pg_advisory_xact_lock(hashtextextended('ootd-oauth-config:'||p_provider,0));
 if not exists(select 1 from public.ootd_social_oauth_config where provider=p_provider and revision=p_config_revision and secret_id is not null) then return false;end if;
 if not public.ootd_social_oauth_start(p_provider,p_owner,p_session_hash,p_state_hash) then return false;end if;
 update public.ootd_social_oauth_states set config_revision=p_config_revision where state_hash=p_state_hash;
 return found;
end $$;
-- Resolve provider only from the server-side state. Atomically consume it once.
create function public.ootd_oauth_claim(p_owner uuid,p_session_hash text,p_state_hash text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare s public.ootd_social_oauth_states%rowtype; rev bigint;
begin
 select * into s from public.ootd_social_oauth_states where state_hash=p_state_hash and owner_id=p_owner and session_hash=p_session_hash and consumed_at is null and expires_at>now();
 if not found or s.config_revision is null then return null;end if;
 if not exists(select 1 from public.ootd_social_oauth_config where provider=s.provider and revision=s.config_revision and secret_id is not null) then return null;end if;
 rev:=public.ootd_social_oauth_consume(s.provider,p_owner,p_session_hash,p_state_hash);
 if rev is null then return null;end if;
 return jsonb_build_object('provider',s.provider,'revision',rev,'config_revision',s.config_revision);
end $$;
-- Serialize configuration changes and final writes through the same advisory lock.
create function public.ootd_oauth_commit(p_provider text,p_value text,p_metadata jsonb,p_expected bigint,p_config_revision bigint)
returns boolean language plpgsql security invoker set search_path='' as $$
begin
 perform pg_advisory_xact_lock(hashtextextended('ootd-oauth-config:'||p_provider,0));
 if p_value is null or p_metadata is null or not exists(select 1 from public.ootd_social_oauth_config where provider=p_provider and revision=p_config_revision and secret_id is not null) then return false;end if;
 if p_provider='meta' then return public.ootd_social_oauth_store_meta(p_value,p_metadata,p_expected);
 elsif p_provider='threads' then
  if coalesce(p_metadata->>'username','')<>'ootd.web.id' or coalesce(p_metadata->>'account_id','') !~ '^[0-9]{1,100}$' then return false;end if;
  return public.ootd_threads_store(p_value,p_metadata,p_expected);
 end if;
 return false;
end $$;
-- The private writer obtains the same advisory lock before changing configuration.
create or replace function public.ootd_oauth_config_save(p_provider text,p_secret text,p_login_config_id text,p_expected bigint) returns boolean language plpgsql security invoker set search_path='' as $$
begin
 perform pg_advisory_xact_lock(hashtextextended('ootd-oauth-config:'||p_provider,0));
 return ootd_private.oauth_config_save(p_provider,p_secret,p_login_config_id,p_expected);
end $$;
revoke all on function ootd_private.oauth_config_read(text),ootd_private.oauth_config_save(text,text,text,bigint),public.ootd_oauth_config_read(text),public.ootd_oauth_config_save(text,text,text,bigint),public.ootd_oauth_begin(text,uuid,text,text,bigint),public.ootd_oauth_claim(uuid,text,text),public.ootd_oauth_commit(text,text,jsonb,bigint,bigint) from public,anon,authenticated,service_role;
grant execute on function ootd_private.oauth_config_read(text),ootd_private.oauth_config_save(text,text,text,bigint),public.ootd_oauth_config_read(text),public.ootd_oauth_config_save(text,text,text,bigint),public.ootd_oauth_begin(text,uuid,text,text,bigint),public.ootd_oauth_claim(uuid,text,text),public.ootd_oauth_commit(text,text,jsonb,bigint,bigint) to service_role;
