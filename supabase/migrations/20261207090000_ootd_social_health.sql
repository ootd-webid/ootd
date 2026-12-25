-- Independent provider health; no credential is ever returned to a client or rotated by a check.
create table public.ootd_social_health(
 provider text primary key check(provider in ('meta','threads')),
 state text not null default 'pending' check(state in ('pending','healthy','attention','invalid','disconnected')),
 code text check(code is null or code ~ '^[a-z0-9_]{1,80}$'),
 connection_revision bigint,
 checked_at timestamptz,
 last_success_at timestamptz,
 ticket uuid unique,
 dispatched_at timestamptz,
 claimed_at timestamptz
);
insert into public.ootd_social_health(provider) values ('meta'),('threads');
alter table public.ootd_social_health enable row level security;
revoke all on public.ootd_social_health from public,anon,authenticated,service_role;
grant select,update on public.ootd_social_health to service_role;
create function public.ootd_social_health_start(p_provider text) returns uuid language plpgsql security invoker set search_path='' as $$
declare t uuid;
begin
 update public.ootd_social_health set ticket=gen_random_uuid(),dispatched_at=now(),claimed_at=null
 where provider=p_provider and (ticket is null or dispatched_at<now()-interval '3 minutes') returning ticket into t;
 return t;
end $$;
create function public.ootd_social_health_claim(p_ticket uuid) returns jsonb language plpgsql security invoker set search_path='' as $$
declare p text; rev bigint;
begin
 update public.ootd_social_health set claimed_at=now() where ticket=p_ticket and claimed_at is null and dispatched_at>now()-interval '3 minutes' returning provider into p;
 if not found then return null;end if;
 if p='meta' then select revision into rev from public.ootd_social_connection where id;
 else select revision into rev from public.ootd_threads_connection where id;end if;
 return jsonb_build_object('provider',p,'revision',rev);
end $$;
-- Lock the lease then current credential revision. A delayed check cannot overwrite a new OAuth login or refresh.
create function public.ootd_social_health_finish(p_ticket uuid,p_expected bigint,p_state text,p_code text,p_metadata jsonb) returns boolean language plpgsql security invoker set search_path='' as $$
declare p text; rev bigint; has_secret boolean; current_account text;
begin
 if p_state is null or p_state not in ('healthy','attention','invalid','disconnected') or (p_code is not null and p_code !~ '^[a-z0-9_]{1,80}$') then return false;end if;
 select provider into p from public.ootd_social_health where ticket=p_ticket and claimed_at is not null and dispatched_at>now()-interval '3 minutes' for update;
 if not found then return false;end if;
 if p='meta' then select revision,secret_id is not null into rev,has_secret from public.ootd_social_connection where id for update;
 else select revision,secret_id is not null,account_id into rev,has_secret,current_account from public.ootd_threads_connection where id for update;end if;
 if rev is distinct from p_expected then
  update public.ootd_social_health set ticket=null,claimed_at=null where provider=p;
  return false;
 end if;
 if (p_state='disconnected') is distinct from (not has_secret) and p_state<>'attention' then return false;end if;
 if p_state='healthy' then
  if p_metadata is null then return false;end if;
  if p='meta' then
   update public.ootd_social_connection set state='valid',checked_at=now(),expires_at=(p_metadata->>'expires_at')::timestamptz,data_expires_at=(p_metadata->>'data_expires_at')::timestamptz where id;
  else
   if current_account is null or current_account is distinct from p_metadata->>'account_id' or coalesce((p_metadata->>'expires_at')::timestamptz<=now(),true) then return false;end if;
   update public.ootd_threads_connection set state='valid',checked_at=now(),expires_at=(p_metadata->>'expires_at')::timestamptz where id;
  end if;
 elsif p_state='invalid' then
  -- Definitive validation failure only. Preserve identity, secret, expiry and enabled settings.
  if p='meta' then update public.ootd_social_connection set state='invalid',checked_at=now() where id;
  else update public.ootd_threads_connection set state='invalid',checked_at=now() where id;end if;
 end if;
 update public.ootd_social_health set state=p_state,code=p_code,connection_revision=rev,checked_at=now(),last_success_at=case when p_state='healthy' then now() else last_success_at end,ticket=null,claimed_at=null where provider=p;
 return true;
end $$;
create function public.ootd_social_health_status(p_provider text) returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('state',case when h.connection_revision is distinct from c.revision then 'pending' else h.state end,'code',case when h.connection_revision=c.revision then h.code end,'checked_at',case when h.connection_revision=c.revision then h.checked_at end,'last_success_at',case when h.connection_revision=c.revision then h.last_success_at end,'running',coalesce(h.ticket is not null and h.dispatched_at>now()-interval '3 minutes',false),'expired_lease',coalesce(h.ticket is not null and h.dispatched_at<=now()-interval '3 minutes',false))
 from public.ootd_social_health h
 join (select 'meta'::text provider,revision from public.ootd_social_connection where id union all select 'threads',revision from public.ootd_threads_connection where id) c on c.provider=h.provider
 where h.provider=p_provider
$$;
create function ootd_private.social_health_dispatch() returns void language plpgsql security invoker set search_path='' as $$
declare p text; t uuid;
begin
 foreach p in array array['meta','threads'] loop
  t:=public.ootd_social_health_start(p);
  if t is not null then
   perform net.http_post(url:='https://iwpnvfoyjxhgaiegnaza.supabase.co/functions/v1/ootd-social',headers:=jsonb_build_object('Content-Type','application/json','x-ootd-health-ticket',t::text),body:='{}'::jsonb,timeout_milliseconds:=90000);
  end if;
 end loop;
end $$;
revoke all on function public.ootd_social_health_start(text),public.ootd_social_health_claim(uuid),public.ootd_social_health_finish(uuid,bigint,text,text,jsonb),public.ootd_social_health_status(text),ootd_private.social_health_dispatch() from public,anon,authenticated,service_role;
grant execute on function public.ootd_social_health_start(text),public.ootd_social_health_claim(uuid),public.ootd_social_health_finish(uuid,bigint,text,text,jsonb),public.ootd_social_health_status(text) to service_role;
-- UTC/GMT 05:00 and 17:00 = 12:00 and 00:00 WIB. Separate from existing publication and refresh clocks.
select cron.schedule('ootd-social-health','0 5,17 * * *','select ootd_private.social_health_dispatch()');
