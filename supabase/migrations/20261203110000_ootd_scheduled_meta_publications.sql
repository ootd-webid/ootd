-- Durable, service-only publication ledger. No historical draft is replayed.
-- Activation remains explicit, after the worker and its dependencies are deployed.
create table public.ootd_social_publish_control (
 id boolean primary key default true check(id),
 enabled_since timestamptz
);
insert into public.ootd_social_publish_control(id) values(true);
create table public.ootd_social_publications (
 queue_id uuid primary key,
 platform text not null,
 slot timestamptz not null,
 draft_revision bigint not null,
 state text not null default 'queued' check(state in ('queued','preparing','retry','sending','submitted','published','failed','uncertain')),
 attempts integer not null default 0 check(attempts between 0 and 3),
 next_attempt_at timestamptz not null default now(),
 ticket uuid not null unique default gen_random_uuid(),
 dispatched_at timestamptz,
 updated_at timestamptz not null default now(),
 remote_id text,
 published_at timestamptz,
 error_code text,
 comment_state text not null default 'none' check(comment_state in ('none','pending','published','uncertain','failed')),
 comment_id text,
 unique(platform,slot)
);
alter table public.ootd_social_publish_control enable row level security;
alter table public.ootd_social_publications enable row level security;
revoke all on public.ootd_social_publish_control,public.ootd_social_publications from public,anon,authenticated;
grant select,update on public.ootd_social_publish_control to service_role;
grant select,insert,update on public.ootd_social_publications to service_role;
create index ootd_social_publications_due_idx on public.ootd_social_publications(state,next_attempt_at);

-- Old clients may not edit/reschedule a draft already being sent or published.
-- Preserve the ledger even if a historical draft is later removed.
create function ootd_private.social_publication_guard() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if exists(select 1 from public.ootd_social_publications j where j.queue_id=old.id and j.state in ('sending','submitted','published','uncertain')) then
  if tg_op='DELETE' then raise exception 'publication_locked'; end if;
  -- Permit a product deletion FK to clear its reference; never permit a new slot or state.
  if (new.slot,new.platform,new.state,new.caption,new.media_paths,new.affiliate_url,new.content_kind,new.archived_at) is distinct from
     (old.slot,old.platform,old.state,old.caption,old.media_paths,old.affiliate_url,old.content_kind,old.archived_at)
     or (new.product_id is distinct from old.product_id and new.product_id is not null) then
   raise exception 'publication_locked';
  end if;
 end if;
 if tg_op='DELETE' then return old;end if;return new;
end $$;
revoke all on function ootd_private.social_publication_guard() from public,anon,authenticated,service_role;
create trigger ootd_social_publication_guard before update or delete on public.ootd_social_queue for each row execute function ootd_private.social_publication_guard();

-- Same advisory lock as calendar/draft mutations. The actual due time and calendar
-- are checked again immediately before sending any public side effect.
create function ootd_private.social_publication_eligible(q public.ootd_social_queue) returns boolean
language plpgsql stable security definer set search_path='' as $$
declare cfg public.ootd_social_settings%rowtype; since timestamptz;
begin
 select enabled_since into since from public.ootd_social_publish_control where id;
 select * into cfg from public.ootd_social_settings where id;
 return coalesce(since is not null and cfg.enabled and q.slot>=since and q.slot<=now()
  and q.slot>now()-interval '15 minutes' and q.state='draft' and q.archived_at is null
  and ootd_private.social_draft_matches(cfg,q)
  and exists(select 1 from public.ootd_social_connection c where c.id and c.state='valid'
    and (c.expires_at is null or c.expires_at>now()) and (c.data_expires_at is null or c.data_expires_at>now()))
  and exists(select 1 from public.products p where p.id=q.product_id and p.status='active' and p.deleted_at is null and p.affiliate_url=q.affiliate_url),false);
end $$;
revoke all on function ootd_private.social_publication_eligible(public.ootd_social_queue) from public,anon,authenticated,service_role;

create function public.ootd_social_publish_tick() returns bigint language plpgsql security definer set search_path='' as $$
declare j public.ootd_social_publications%rowtype; req bigint;
begin
 if not pg_try_advisory_xact_lock(704481122::bigint) then return null;end if;
 -- A lost response after the public request is never automatically replayed.
 update public.ootd_social_publications set state='uncertain',error_code='send_outcome_unknown',updated_at=now()
 where (state='sending' and updated_at<now()-interval '5 minutes') or (state='submitted' and slot<now()-interval '24 hours');
 update public.ootd_social_publications set state=case when attempts<3 then 'retry' else 'failed' end,
 error_code='prepare_timeout',next_attempt_at=now(),updated_at=now(),ticket=gen_random_uuid(),dispatched_at=null
 where state='preparing' and updated_at<now()-interval '5 minutes';
 update public.ootd_social_publications set state='failed',error_code='window_expired',updated_at=now()
 where state in ('queued','retry') and slot<=now()-interval '15 minutes';
 update public.ootd_social_publications set comment_state='uncertain',updated_at=now()
 where comment_state='pending' and updated_at<now()-interval '5 minutes';
 insert into public.ootd_social_publications(queue_id,platform,slot,draft_revision)
 select q.id,q.platform,q.slot,q.revision from public.ootd_social_queue q
 where q.state='draft' and q.slot<=now() and q.slot>now()-interval '15 minutes'
 and ootd_private.social_publication_eligible(q) on conflict do nothing;
 -- Submitted Facebook Reels are polled read-only; a lost status response cannot republish.
 select p.* into j from public.ootd_social_publications p
 left join public.ootd_social_queue q on q.id=p.queue_id
 where ((p.state in ('queued','retry') and p.attempts<3 and q.revision=p.draft_revision
    and ootd_private.social_publication_eligible(q))
   or (p.state='submitted' and p.remote_id is not null))
 and p.next_attempt_at<=now() and (p.dispatched_at is null or p.dispatched_at<now()-interval '3 minutes')
 order by p.slot,p.queue_id limit 1 for update of p skip locked;
 if not found then return null;end if;
 update public.ootd_social_publications set ticket=gen_random_uuid(),dispatched_at=now()
 where queue_id=j.queue_id returning * into j;
 select net.http_post(url:='https://iwpnvfoyjxhgaiegnaza.supabase.co/functions/v1/ootd-social',
 headers:=jsonb_build_object('Content-Type','application/json','x-ootd-publish-ticket',j.ticket::text),
 body:='{"action":"publish_scheduled"}'::jsonb,timeout_milliseconds:=120000) into req;
 return req;
end $$;
revoke all on function public.ootd_social_publish_tick() from public,anon,authenticated,service_role;

-- Only a fresh ticket issued by the database can obtain work. No token is returned.
create function public.ootd_social_publish_claim(run_ticket uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare j public.ootd_social_publications%rowtype; q public.ootd_social_queue%rowtype;
begin
 perform pg_advisory_xact_lock(704481122::bigint);
 select * into j from public.ootd_social_publications where ticket=run_ticket and dispatched_at>now()-interval '3 minutes' for update;
 if not found then return null;end if;
 if j.state='submitted' then
  -- Consume the ticket's dispatch by moving its timestamp out of the claim window.
  update public.ootd_social_publications set dispatched_at=null,next_attempt_at=now()+interval '1 minute',updated_at=now() where queue_id=j.queue_id;
  return jsonb_build_object('mode','poll','queue_id',j.queue_id,'remote_id',j.remote_id);
 end if;
 if j.state not in ('queued','retry') or j.attempts>=3 then return null;end if;
 select * into q from public.ootd_social_queue where id=j.queue_id for update;
 if not found or q.revision<>j.draft_revision or not ootd_private.social_publication_eligible(q) then
  update public.ootd_social_publications set state='failed',error_code='draft_changed',updated_at=now() where queue_id=j.queue_id;
  return null;
 end if;
 update public.ootd_social_publications set state='preparing',attempts=attempts+1,updated_at=now()
 where queue_id=j.queue_id;
 return jsonb_build_object('mode','publish','queue_id',q.id,'platform',q.platform,'product_id',q.product_id,'caption',q.caption,
 'affiliate_url',q.affiliate_url,'content_kind',q.content_kind,'media_paths',q.media_paths,'comment_hashtags',q.comment_hashtags);
end $$;

create function public.ootd_social_publish_begin(run_ticket uuid) returns boolean language plpgsql security definer set search_path='' as $$
declare j public.ootd_social_publications%rowtype; q public.ootd_social_queue%rowtype;
begin
 perform pg_advisory_xact_lock(704481122::bigint);
 select * into j from public.ootd_social_publications where ticket=run_ticket and state='preparing' for update;
 if not found then return false;end if;
 select * into q from public.ootd_social_queue where id=j.queue_id for update;
 if not found or q.revision<>j.draft_revision or not ootd_private.social_publication_eligible(q) then
  update public.ootd_social_publications set state='failed',error_code='draft_changed',updated_at=now() where queue_id=j.queue_id;return false;
 end if;
 update public.ootd_social_publications set state='sending',updated_at=now() where queue_id=j.queue_id;
 return true;
end $$;

create function public.ootd_social_publish_finish(run_ticket uuid,outcome text,meta_id text default null,reason text default null) returns boolean
language plpgsql security invoker set search_path='' as $$
declare j public.ootd_social_publications%rowtype; final_state text;
begin
 select * into j from public.ootd_social_publications where ticket=run_ticket for update;
 if not found then return false;end if;
 if reason is not null and reason!~'^[a-z0-9_]{1,80}$' then return false;end if;
 if meta_id is not null and meta_id!~'^[0-9_]{1,100}$' then return false;end if;
 if j.state='preparing' and outcome in ('retry','failed') then
  final_state:=case when outcome='retry' and j.attempts>=3 then 'failed' else outcome end;
 elsif j.state in ('sending','uncertain','submitted') and outcome in ('published','submitted','uncertain','failed') then
  if j.state='uncertain' and outcome not in ('published','submitted') then return false;end if;
  if outcome in ('published','submitted') and coalesce(meta_id,j.remote_id) is null then return false;end if;
  final_state:=outcome;
 else return false;end if;
 update public.ootd_social_publications set state=final_state,remote_id=coalesce(meta_id,remote_id),error_code=reason,
  published_at=case when final_state='published' then coalesce(published_at,now()) else published_at end,
  next_attempt_at=now()+case when final_state='retry' then make_interval(mins=>j.attempts) else interval '1 minute' end,
  dispatched_at=null,updated_at=now()
 where queue_id=j.queue_id;
 return true;
end $$;

create function public.ootd_social_publish_comment(run_ticket uuid,outcome text,meta_id text default null) returns boolean
language plpgsql security invoker set search_path='' as $$
begin
 if meta_id is not null and meta_id!~'^[0-9_]{1,100}$' then return false;end if;
 update public.ootd_social_publications set comment_state=outcome,comment_id=coalesce(meta_id,comment_id),updated_at=now()
 where ticket=run_ticket and state='published' and
 ((comment_state='none' and outcome='pending') or (comment_state='pending' and outcome in ('published','failed','uncertain')))
 and (outcome<>'published' or meta_id is not null);
 return found;
end $$;
revoke all on function public.ootd_social_publish_claim(uuid),public.ootd_social_publish_begin(uuid),public.ootd_social_publish_finish(uuid,text,text,text),public.ootd_social_publish_comment(uuid,text,text) from public,anon,authenticated;
grant execute on function public.ootd_social_publish_claim(uuid),public.ootd_social_publish_begin(uuid),public.ootd_social_publish_finish(uuid,text,text,text),public.ootd_social_publish_comment(uuid,text,text) to service_role;
-- The cron is inert for new publication jobs until enabled_since is set explicitly.
-- Deploy this migration before the worker; activate only after smoke tests.
select cron.schedule('ootd-social-publish','* * * * *','select public.ootd_social_publish_tick()');
