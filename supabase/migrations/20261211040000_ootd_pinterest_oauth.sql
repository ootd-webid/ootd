-- Pinterest OAuth provider extension. Credentials remain service-only in Vault.
alter table public.ootd_social_oauth_states drop constraint ootd_social_oauth_states_provider_check;
alter table public.ootd_social_oauth_states add constraint ootd_social_oauth_states_provider_check check(provider in ('meta','threads','pinterest'));
alter table public.ootd_social_oauth_states drop constraint ootd_social_oauth_states_redirect_uri_check;
alter table public.ootd_social_oauth_states add constraint ootd_social_oauth_states_redirect_uri_check check(
 (provider in ('meta','threads') and redirect_uri='https://studio.ootd.web.id/integrasi/oauth/callback')
 or (provider='pinterest' and redirect_uri='https://studio.ootd.web.id/integrasi/oauth/callback'));
alter table public.ootd_social_oauth_config drop constraint ootd_social_oauth_config_provider_check;
alter table public.ootd_social_oauth_config add constraint ootd_social_oauth_config_provider_check check(provider in ('meta','threads','pinterest'));
insert into public.ootd_social_oauth_config(provider) values('pinterest') on conflict(provider) do nothing;
create table public.ootd_pinterest_connection(
 id boolean primary key default true check(id),
 state text not null default 'disconnected' check(state in ('disconnected','valid','invalid')),
 username text,
 account_type text,
 expires_at timestamptz,
 checked_at timestamptz,
 revision bigint not null default 0,
 secret_id uuid
);
insert into public.ootd_pinterest_connection(id) values(true) on conflict(id) do nothing;
alter table public.ootd_pinterest_connection enable row level security;
revoke all on public.ootd_pinterest_connection from public,anon,authenticated,service_role;
grant select,insert,update,delete on public.ootd_pinterest_connection to service_role;
revoke all on function public.ootd_social_oauth_start(text,uuid,text,text),public.ootd_social_oauth_consume(text,uuid,text,text),public.ootd_social_oauth_store_meta(text,jsonb,bigint) from public,anon,authenticated,service_role;
create or replace function public.ootd_social_oauth_start(p_provider text,p_owner uuid,p_session_hash text,p_state_hash text)
returns boolean language plpgsql security invoker set search_path='' as $$
declare rev bigint; redirect text;
begin
 if p_provider is null or p_provider not in ('meta','threads','pinterest') or p_owner is null or p_session_hash !~ '^[0-9a-f]{64}$' or p_state_hash !~ '^[0-9a-f]{64}$' then return false;end if;
 perform pg_advisory_xact_lock(hashtextextended('ootd-social-oauth:'||p_owner::text||':'||p_provider,0));
 delete from public.ootd_social_oauth_states where expires_at<now()-interval '1 day';
 if (select count(*) from public.ootd_social_oauth_states where owner_id=p_owner and provider=p_provider and created_at>now()-interval '10 minutes')>=3 then return false;end if;
 if p_provider='meta' then select revision into rev from public.ootd_social_connection where id;
 elsif p_provider='threads' then select revision into rev from public.ootd_threads_connection where id;
 else select revision into rev from public.ootd_pinterest_connection where id;end if;
 if rev is null then return false;end if;
 redirect:=case when p_provider='pinterest' then 'https://studio.ootd.web.id/integrasi/oauth/callback' else 'https://studio.ootd.web.id/integrasi/oauth/callback' end;
 insert into public.ootd_social_oauth_states(state_hash,provider,owner_id,session_hash,expected_revision,redirect_uri,expires_at)
 values(p_state_hash,p_provider,p_owner,p_session_hash,rev,redirect,now()+interval '10 minutes') on conflict(state_hash) do nothing;
 return found;
end $$;
create or replace function public.ootd_social_oauth_consume(p_provider text,p_owner uuid,p_session_hash text,p_state_hash text)
returns bigint language plpgsql security invoker set search_path='' as $$
declare rev bigint; claimed bigint;
begin
 if p_provider='meta' then select revision into rev from public.ootd_social_connection where id;
 elsif p_provider='threads' then select revision into rev from public.ootd_threads_connection where id;
 elsif p_provider='pinterest' then select revision into rev from public.ootd_pinterest_connection where id;
 else return null;end if;
 update public.ootd_social_oauth_states set consumed_at=now() where provider=p_provider and owner_id=p_owner and session_hash=p_session_hash and state_hash=p_state_hash and consumed_at is null and expires_at>now() and expected_revision=rev returning expected_revision into claimed;
 return claimed;
end $$;
grant execute on function public.ootd_social_oauth_start(text,uuid,text,text),public.ootd_social_oauth_consume(text,uuid,text,text),public.ootd_social_oauth_store_meta(text,jsonb,bigint) to service_role;

-- Store the Pinterest access token and refresh token only in Vault.
create function public.ootd_pinterest_store(p_value text,p_metadata jsonb,p_expected bigint)
returns boolean language plpgsql security definer set search_path='' as $$
declare old_id uuid; sid uuid; creds jsonb;
begin
 if p_value is null or length(p_value)>22000 or p_expected is null or p_metadata->>'state'<>'valid'
 or coalesce(p_metadata->>'username','') !~ '^[A-Za-z0-9_.-]{1,100}$' or coalesce(p_metadata->>'expires_at','') !~ '^20[0-9]{2}-' then return false;end if;
 begin creds:=p_value::jsonb; exception when others then return false; end;
 if coalesce(creds->>'token','')='' or coalesce(creds->>'refreshToken','')='' or coalesce(creds->>'appSecret','')='' then return false;end if;
 select secret_id into old_id from public.ootd_pinterest_connection where id and revision=p_expected for update;
 if not found then return false;end if;
 if old_id is null then sid:=vault.create_secret(p_value,'ootd_pinterest_connection','Pinterest OAuth credentials');else perform vault.update_secret(old_id,p_value);sid:=old_id;end if;
 update public.ootd_pinterest_connection set state='valid',username=p_metadata->>'username',account_type=p_metadata->>'account_type',expires_at=(p_metadata->>'expires_at')::timestamptz,checked_at=(p_metadata->>'checked_at')::timestamptz,revision=revision+1,secret_id=sid where id and revision=p_expected;
 return found;
end $$;

create function public.ootd_pinterest_disconnect(p_expected bigint)
returns boolean language plpgsql security definer set search_path='' as $$
declare sid uuid;
begin
 select secret_id into sid from public.ootd_pinterest_connection where id and revision=p_expected for update;
 if not found then return false;end if;
 if sid is not null then delete from vault.secrets where id=sid;end if;
 update public.ootd_pinterest_connection set state='disconnected',username=null,account_type=null,expires_at=null,checked_at=now(),secret_id=null,revision=revision+1 where id and revision=p_expected;
 return found;
end $$;
revoke all on function public.ootd_pinterest_disconnect(bigint),public.ootd_pinterest_store(text,jsonb,bigint) from public,anon,authenticated,service_role;
grant execute on function public.ootd_pinterest_disconnect(bigint),public.ootd_pinterest_store(text,jsonb,bigint) to service_role;

create or replace function ootd_private.oauth_config_save(p_provider text,p_secret text,p_login_config_id text,p_expected bigint)
returns boolean language plpgsql security definer set search_path='' as $$
declare c public.ootd_social_oauth_config%rowtype; sid uuid;
begin
 if p_provider is null or p_provider not in ('meta','threads','pinterest') or p_secret is null or p_expected is null
 or (p_provider='pinterest' and (length(p_secret)<16 or length(p_secret)>256 or p_secret ~ '[[:space:][:cntrl:]]'))
 or (p_provider<>'pinterest' and p_secret !~ '^[a-fA-F0-9]{32}$')
 or (p_provider in ('threads','pinterest') and p_login_config_id is not null)
 or (p_login_config_id is not null and p_login_config_id !~ '^[0-9]{1,100}$') then return false;end if;
 select * into c from public.ootd_social_oauth_config where provider=p_provider for update;
 if not found or c.revision<>p_expected then return false;end if;
 sid:=c.secret_id;
 if sid is null then sid:=vault.create_secret(p_secret,'ootd_oauth_app_'||p_provider,'OAuth app configuration');else perform vault.update_secret(sid,p_secret);end if;
 update public.ootd_social_oauth_config set secret_id=sid,login_config_id=p_login_config_id,revision=revision+1,verified_at=now() where provider=p_provider;
 return true;
end $$;

create or replace function public.ootd_oauth_commit(p_provider text,p_value text,p_metadata jsonb,p_expected bigint,p_config_revision bigint)
returns boolean language plpgsql security invoker set search_path='' as $$
begin
 perform pg_advisory_xact_lock(hashtextextended('ootd-oauth-config:'||p_provider,0));
 if p_value is null or p_metadata is null or not exists(select 1 from public.ootd_social_oauth_config where provider=p_provider and revision=p_config_revision and secret_id is not null) then return false;end if;
 if p_provider='meta' then return public.ootd_social_oauth_store_meta(p_value,p_metadata,p_expected);
 elsif p_provider='threads' then
  if coalesce(p_metadata->>'username','')<>'ootd.web.id' or coalesce(p_metadata->>'account_id','') !~ '^[0-9]{1,100}$' then return false;end if;
  return public.ootd_threads_store(p_value,p_metadata,p_expected);
 elsif p_provider='pinterest' then
  if p_metadata->>'state'<>'valid' or coalesce(p_metadata->>'username','') !~ '^[A-Za-z0-9_.-]{1,100}$' or coalesce(p_metadata->>'expires_at','') !~ '^20[0-9]{2}-' then return false;end if;
  return public.ootd_pinterest_store(p_value,p_metadata,p_expected);
 end if;
 return false;
end $$;
