-- Preserve the original RPC during rolling upgrades.
create function public.reserve_admin_login_v2(p_key_hash text) returns timestamptz
language plpgsql security invoker set search_path = '' as $$
declare recent timestamptz[]; t timestamptz; last_attempt timestamptz;
begin
 if p_key_hash is null or p_key_hash !~ '^[a-f0-9]{64}$' then return null; end if;
 insert into ootd_private.login_attempts(key_hash) values(p_key_hash) on conflict do nothing;
 select attempts into recent from ootd_private.login_attempts where key_hash=p_key_hash for update;
 t := clock_timestamp();
 select coalesce(array_agg(a), '{}'::timestamptz[]),max(a) into recent,last_attempt from unnest(recent) a where a > t - interval '15 minutes';
 if cardinality(recent)>=5 then return null; end if;
 if last_attempt is not null and last_attempt>=t then t:=last_attempt+interval '1 microsecond'; end if;
 update ootd_private.login_attempts set attempts=array_append(recent,t),updated_at=t where key_hash=p_key_hash;
 return t;
end; $$;
create function public.release_admin_login_v2(p_key_hash text,p_attempt timestamptz) returns void
language sql security invoker set search_path = '' as $$
 update ootd_private.login_attempts set attempts=array_remove(attempts,p_attempt),updated_at=clock_timestamp()
 where key_hash=p_key_hash and p_attempt=any(attempts);
$$;
revoke all on function public.reserve_admin_login_v2(text), public.release_admin_login_v2(text,timestamptz) from public, anon, authenticated;
grant execute on function public.reserve_admin_login_v2(text), public.release_admin_login_v2(text,timestamptz) to service_role;
