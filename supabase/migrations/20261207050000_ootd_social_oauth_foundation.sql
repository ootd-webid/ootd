-- Additive foundation. Does not change any current credential, scheduler, or connection state.
create table public.ootd_social_oauth_states(
 state_hash text primary key check(state_hash ~ '^[0-9a-f]{64}$'),
 provider text not null check(provider in ('meta','threads')),
 owner_id uuid not null,
 session_hash text not null check(session_hash ~ '^[0-9a-f]{64}$'),
 expected_revision bigint not null check(expected_revision>=0),
 redirect_uri text not null check(redirect_uri='https://studio.ootd.web.id/integrasi/oauth/callback'),
 created_at timestamptz not null default now(),
 expires_at timestamptz not null,
 consumed_at timestamptz
);
alter table public.ootd_social_oauth_states enable row level security;
revoke all on public.ootd_social_oauth_states from public,anon,authenticated,service_role;
grant select,insert,update,delete on public.ootd_social_oauth_states to service_role;
create index ootd_social_oauth_states_owner_idx on public.ootd_social_oauth_states(owner_id,provider,created_at);
create index ootd_social_oauth_states_expiry_idx on public.ootd_social_oauth_states(expires_at);

-- Service-only. The caller must already have checked Owner and security session.
-- Lock initiation per owner/provider to make the rate limit atomic.
create function public.ootd_social_oauth_start(p_provider text,p_owner uuid,p_session_hash text,p_state_hash text)
returns boolean language plpgsql security invoker set search_path='' as $$
declare rev bigint;
begin
 if p_provider is null or p_provider not in ('meta','threads') or p_owner is null
 or p_session_hash is null or p_session_hash !~ '^[0-9a-f]{64}$'
 or p_state_hash is null or p_state_hash !~ '^[0-9a-f]{64}$' then return false;end if;
 perform pg_advisory_xact_lock(hashtextextended('ootd-social-oauth:'||p_owner::text||':'||p_provider,0));
 delete from public.ootd_social_oauth_states where expires_at<now()-interval '1 day';
 if (select count(*) from public.ootd_social_oauth_states where owner_id=p_owner and provider=p_provider and created_at>now()-interval '10 minutes')>=3 then return false;end if;
 if p_provider='meta' then select revision into rev from public.ootd_social_connection where id;
 else select revision into rev from public.ootd_threads_connection where id;end if;
 if rev is null then return false;end if;
 insert into public.ootd_social_oauth_states(state_hash,provider,owner_id,session_hash,expected_revision,redirect_uri,expires_at)
 values(p_state_hash,p_provider,p_owner,p_session_hash,rev,'https://studio.ootd.web.id/integrasi/oauth/callback',now()+interval '10 minutes')
 on conflict(state_hash) do nothing;
 return found;
end $$;

-- Exactly one successful claim. No authorization code or token is stored in this table.
-- The final credential store must independently compare the returned revision.
create function public.ootd_social_oauth_consume(p_provider text,p_owner uuid,p_session_hash text,p_state_hash text)
returns bigint language plpgsql security invoker set search_path='' as $$
declare rev bigint; claimed bigint;
begin
 if p_provider='meta' then select revision into rev from public.ootd_social_connection where id;
 elsif p_provider='threads' then select revision into rev from public.ootd_threads_connection where id;
 else return null;end if;
 update public.ootd_social_oauth_states
 set consumed_at=now()
 where provider=p_provider and owner_id=p_owner and session_hash=p_session_hash and state_hash=p_state_hash
 and consumed_at is null and expires_at>now() and expected_revision=rev
 returning expected_revision into claimed;
 return claimed;
end $$;

-- Reuse the existing Vault-backed writer while holding the singleton row lock.
-- Never replace a credential modified during the authorization round trip.
create function public.ootd_social_oauth_store_meta(p_value text,p_metadata jsonb,p_expected bigint)
returns boolean language plpgsql security invoker set search_path='' as $$
begin
 if p_value is null or length(p_value)>20000 or p_expected is null
 or p_metadata is null or p_metadata->>'state' is distinct from 'valid'
 or coalesce(p_metadata->>'page_name','')='' or coalesce(p_metadata->>'instagram_username','')='' then return false;end if;
 perform 1 from public.ootd_social_connection where id and revision=p_expected for update;
 if not found then return false;end if;
 perform public.ootd_social_store_secret(p_value,p_metadata);
 return true;
end $$;
revoke all on function public.ootd_social_oauth_start(text,uuid,text,text),public.ootd_social_oauth_consume(text,uuid,text,text),public.ootd_social_oauth_store_meta(text,jsonb,bigint) from public,anon,authenticated,service_role;
grant execute on function public.ootd_social_oauth_start(text,uuid,text,text),public.ootd_social_oauth_consume(text,uuid,text,text),public.ootd_social_oauth_store_meta(text,jsonb,bigint) to service_role;
