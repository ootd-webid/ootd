-- Durable Meta inbox: access restricted to service role; owner controls via existing verified Edge gate.
create table public.ootd_message_control(
 provider text primary key check(provider in ('facebook','instagram')),
 mode text not null default 'review' check(mode in ('off','review','auto')),
 revision bigint not null default 0,
 last_inbound_at timestamptz,
 verified_at timestamptz,
 activated_at timestamptz
);
insert into public.ootd_message_control(provider) values('facebook'),('instagram');
create table public.ootd_message_inbox(
 provider text not null references public.ootd_message_control(provider),
 mid text not null check(char_length(mid) between 1 and 255),
 sender text check(sender is null or sender ~ '^[0-9]{1,100}$'),
 received_at timestamptz not null,
 body text check(body is null or char_length(body)<=1000),
 kind text not null check(kind in ('text','attachment','echo')),
 state text not null check(state in ('queued','review','echo','preparing','sending','replied','uncertain')),
 reason text check(reason is null or char_length(reason)<=80),
 ticket uuid unique,
 connection_revision bigint,
 control_revision bigint,
 updated_at timestamptz not null default now(),
 primary key(provider,mid)
);
create index ootd_message_inbox_work_idx on public.ootd_message_inbox(state,received_at) where state='queued';
create index ootd_message_inbox_sender_idx on public.ootd_message_inbox(provider,sender,received_at desc) where sender is not null;
alter table public.ootd_message_control enable row level security;
alter table public.ootd_message_inbox enable row level security;
revoke all on public.ootd_message_control,public.ootd_message_inbox from public,anon,authenticated,service_role;
grant select,update on public.ootd_message_control to service_role;
grant select,insert,update on public.ootd_message_inbox to service_role;
create function public.ootd_message_ingest(events jsonb) returns integer language plpgsql security invoker set search_path='' as $$
declare e record; n integer:=0; m text; added boolean;
begin
 if events is null or jsonb_typeof(events)<>'array' or jsonb_array_length(events)>1000 then raise exception 'invalid_batch';end if;
 for e in select * from jsonb_to_recordset(events) as r(provider text,mid text,sender text,created timestamptz,kind text,body text) loop
  if e.provider not in ('facebook','instagram') or e.kind not in ('text','attachment','echo') or e.sender is null or e.sender!~'^[0-9]{1,100}$' or e.mid is null or char_length(e.mid) not between 1 and 255 or e.created is null or e.created<now()-interval '23 hours' or e.created>now()+interval '2 minutes' or char_length(coalesce(e.body,''))>1000 then continue;end if;
  select mode into m from public.ootd_message_control where provider=e.provider for update;
  if m='off' then continue;end if;
  insert into public.ootd_message_inbox(provider,mid,sender,received_at,body,kind,state)
  values(e.provider,e.mid,e.sender,e.created,case when e.kind='text' then e.body end,e.kind,case when e.kind='echo' then 'echo' when m='auto' and e.kind='text' then 'queued' else 'review' end)
  on conflict(provider,mid) do nothing;
  added:=found;
  if not added then continue;end if;
  n:=n+1;
  if e.kind<>'echo' then update public.ootd_message_control set last_inbound_at=greatest(last_inbound_at,e.created) where provider=e.provider;end if;
  -- An outgoing echo or newer customer message supersedes an older unsent job.
  update public.ootd_message_inbox set state='review',reason='superseded',updated_at=now()
  where provider=e.provider and sender=e.sender and mid<>e.mid and state in ('queued','preparing') and received_at<=e.created;
 end loop;
 return n;
end $$;
create function public.ootd_message_save(p_provider text,p_mode text,p_expected bigint) returns boolean language plpgsql security invoker set search_path='' as $$
begin
 if p_mode not in ('off','review','auto') then return false;end if;
 update public.ootd_message_control set mode=p_mode,revision=revision+1,activated_at=case when p_mode='auto' then now() else null end
 where provider=p_provider and revision=p_expected and (p_mode<>'auto' or (mode='review' and verified_at is not null and last_inbound_at>now()-interval '24 hours'));
 if not found then return false;end if;
 update public.ootd_message_inbox set state='review',reason='mode_changed',updated_at=now() where provider=p_provider and state in ('queued','preparing');
 return true;
end $$;
create function ootd_private.message_dispatch() returns void language plpgsql security invoker set search_path='' as $$
declare j record; t uuid;
begin
 if not pg_try_advisory_xact_lock(20261207,1640) then return;end if;
 update public.ootd_message_inbox set state=case when state='sending' then 'uncertain' else 'review' end,reason='lease_expired',updated_at=now() where state in ('preparing','sending') and updated_at<now()-interval '3 minutes';
 update public.ootd_message_inbox set state='review',reason='window_expired',updated_at=now() where state='queued' and received_at<now()-interval '23 hours';
 update public.ootd_message_inbox set body=null,sender=null where received_at<now()-interval '7 days' and (body is not null or sender is not null);
 delete from public.ootd_message_inbox where received_at<now()-interval '30 days';
 for j in select c.provider from public.ootd_message_control c where mode='auto' loop
  if exists(select 1 from public.ootd_message_inbox where provider=j.provider and state in ('preparing','sending')) then continue;end if;
  t:=gen_random_uuid();
  update public.ootd_message_inbox i set state='preparing',ticket=t,updated_at=now(),
    connection_revision=(select revision from public.ootd_social_connection where id and state='valid' and (expires_at is null or expires_at>now()) and (data_expires_at is null or data_expires_at>now())),
    control_revision=(select revision from public.ootd_message_control where provider=j.provider)
  where (i.provider,i.mid)=(select q.provider,q.mid from public.ootd_message_inbox q join public.ootd_message_control c on c.provider=q.provider where q.provider=j.provider and c.mode='auto' and q.state='queued' and q.received_at>greatest(now()-interval '23 hours',c.activated_at) and q.received_at<now()-interval '20 seconds' order by q.received_at limit 1 for update of q skip locked);
  if found then perform net.http_post(url:='https://iwpnvfoyjxhgaiegnaza.supabase.co/functions/v1/ootd-social',headers:=jsonb_build_object('Content-Type','application/json','x-ootd-message-ticket',t::text),body:='{}'::jsonb,timeout_milliseconds:=60000);end if;
 end loop;
end $$;
create function public.ootd_message_claim(p_ticket uuid) returns jsonb language plpgsql security invoker set search_path='' as $$
declare j public.ootd_message_inbox%rowtype;
begin
 select * into j from public.ootd_message_inbox where ticket=p_ticket and state='preparing' and updated_at>now()-interval '2 minutes' for update;
 if not found then return null;end if;
 return to_jsonb(j);
end $$;
create function public.ootd_message_begin(p_ticket uuid) returns boolean language plpgsql security invoker set search_path='' as $$
declare j public.ootd_message_inbox%rowtype; c public.ootd_message_control%rowtype; rev bigint;
begin
 select * into j from public.ootd_message_inbox where ticket=p_ticket and state='preparing' and updated_at>now()-interval '2 minutes';
 if not found then return false;end if;
 select * into c from public.ootd_message_control where provider=j.provider for update;
 select revision into rev from public.ootd_social_connection where id and state='valid' and (expires_at is null or expires_at>now()) and (data_expires_at is null or data_expires_at>now()) for update;
 if rev is null or rev is distinct from j.connection_revision or c.mode<>'auto' or c.revision is distinct from j.control_revision or j.received_at<=greatest(now()-interval '23 hours',c.activated_at) or j.sender is null then return false;end if;
 if exists(select 1 from public.ootd_message_inbox i where i.provider=j.provider and i.sender=j.sender and i.mid<>j.mid and (i.received_at>j.received_at or (i.state in ('echo','sending','replied','uncertain') and i.updated_at>now()-interval '10 minutes'))) then return false;end if;
 if (select count(*) from public.ootd_message_inbox i where i.provider=j.provider and i.state in ('sending','replied','uncertain') and i.updated_at>now()-interval '24 hours')>=30 then return false;end if;
 update public.ootd_message_inbox set state='sending',updated_at=now() where ticket=p_ticket and state='preparing' and updated_at>now()-interval '2 minutes';
 return found;
end $$;
create function public.ootd_message_finish(p_ticket uuid,p_state text,p_reason text) returns boolean language plpgsql security invoker set search_path='' as $$
begin
 if p_state not in ('review','replied','uncertain') or p_reason is null or p_reason!~'^[a-z_]{1,80}$' then return false;end if;
 update public.ootd_message_inbox set state=p_state,reason=p_reason,updated_at=now(),ticket=null where ticket=p_ticket and ((state='preparing' and p_state='review') or (state='sending' and p_state in ('replied','uncertain')));
 return found;
end $$;
revoke all on function public.ootd_message_ingest(jsonb),public.ootd_message_save(text,text,bigint),public.ootd_message_claim(uuid),public.ootd_message_begin(uuid),public.ootd_message_finish(uuid,text,text),ootd_private.message_dispatch() from public,anon,authenticated,service_role;
grant execute on function public.ootd_message_ingest(jsonb),public.ootd_message_save(text,text,bigint),public.ootd_message_claim(uuid),public.ootd_message_begin(uuid),public.ootd_message_finish(uuid,text,text) to service_role;
select cron.schedule('ootd-message-dispatch','* * * * *','select ootd_private.message_dispatch()');
