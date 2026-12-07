-- Bound safe pre-send retries and reconcile ambiguous sends without replaying public POSTs.
alter table public.ootd_threads_queue
 add column publish_attempts integer not null default 0 check(publish_attempts between 0 and 3),
 add column publish_retry_at timestamptz,
 add column reconcile_code text check(reconcile_code is null or reconcile_code in ('container_finished','container_processing','container_expired','container_rejected','provider_published','provider_pending','provider_failed','manual_review','provider_unavailable')),
 add column reconcile_checked_at timestamptz;
alter table public.ootd_social_publications
 add column facebook_video_checkpoint text check(facebook_video_checkpoint is null or (platform='facebook_reels' and facebook_video_checkpoint ~ '^[0-9]{1,100}$')),
 add column reconcile_code text check(reconcile_code is null or reconcile_code in ('container_finished','container_processing','container_expired','container_rejected','provider_published','provider_pending','provider_failed','manual_review','provider_unavailable')),
 add column reconcile_checked_at timestamptz;
create or replace function public.ootd_threads_claim(run_ticket uuid) returns jsonb language plpgsql security invoker set search_path='' as $$
declare j public.ootd_threads_queue%rowtype;
begin
 update public.ootd_threads_queue q set state='preparing',publish_attempts=publish_attempts+1,publish_retry_at=null,updated_at=now()
 where ticket=run_ticket and state='queued' and publish_attempts<3 and coalesce(publish_retry_at,slot)<=now()
 and dispatched_at>now()-interval '3 minutes' and slot<=now() and slot>now()-interval '15 minutes'
 and exists(select 1 from public.ootd_threads_connection c where c.id and c.enabled and c.state='valid' and c.expires_at>now())
 returning * into j;
 if not found then return null;end if;
 return to_jsonb(j);
end $$;
create function public.ootd_threads_retry_pre_send(run_ticket uuid,reason text) returns boolean language plpgsql security invoker set search_path='' as $$
begin
 if reason is null or not (reason in ('threads_container_processing','threads_network_error','threads_response_invalid','threads_http_429') or reason ~ '^threads_http_5[0-9]{2}$') then return false;end if;
 update public.ootd_threads_queue q set state='queued',error_code=reason,ticket=null,dispatched_at=null,publish_retry_at=now()+make_interval(mins=>greatest(1,publish_attempts)),updated_at=now()
 where q.ticket=run_ticket and q.state='preparing' and q.remote_id is null and q.publish_attempts<3
 and now()+make_interval(mins=>greatest(1,publish_attempts))<q.slot+interval '15 minutes';
 return found;
end $$;
-- Compatibility RPC retains its checkpoint requirement; never queues a public send.
create or replace function public.ootd_threads_defer_video_container(run_ticket uuid,container_id text) returns boolean language plpgsql security invoker set search_path='' as $$
begin
 if not exists(select 1 from public.ootd_threads_queue q where q.ticket=run_ticket and q.state='preparing' and q.content_kind='reels' and q.video_container_id=container_id) then return false;end if;
 return public.ootd_threads_retry_pre_send(run_ticket,'threads_container_processing');
end $$;
CREATE OR REPLACE FUNCTION public.ootd_threads_tick()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare c public.ootd_threads_connection%rowtype; j public.ootd_threads_queue%rowtype; t uuid;
begin
 if not pg_try_advisory_xact_lock(704481123::bigint) then return;end if;
 update public.ootd_threads_queue set state='uncertain',error_code='send_outcome_unknown',updated_at=now() where state='sending' and updated_at<now()-interval '5 minutes';
 -- Only a durable checkpoint in the pre-send state can survive a lost worker.
 update public.ootd_threads_queue set state='queued',error_code='threads_container_processing',ticket=null,dispatched_at=null,updated_at=now()
 where state='preparing' and publish_attempts<3 and updated_at<now()-interval '5 minutes' and content_kind='reels' and video_container_id is not null and remote_id is null and slot>now()-interval '15 minutes';
 update public.ootd_threads_queue set state='failed',error_code='prepare_timeout',updated_at=now() where state='preparing' and updated_at<now()-interval '5 minutes';
 update public.ootd_threads_queue set state='failed',error_code='window_expired',updated_at=now() where state='queued' and slot<=now()-interval '15 minutes';
 select * into c from public.ootd_threads_connection where id for update;
 if c.state<>'valid' or c.expires_at<=now() then return;end if;
 if c.expires_at<now()+interval '7 days' and (c.refresh_dispatched_at is null or c.refresh_dispatched_at<now()-interval '12 hours') then
  t:=gen_random_uuid();update public.ootd_threads_connection set refresh_ticket=t,refresh_dispatched_at=now() where id;
  perform net.http_post(url:='https://iwpnvfoyjxhgaiegnaza.supabase.co/functions/v1/ootd-social',headers:=jsonb_build_object('Content-Type','application/json','x-ootd-threads-ticket',t::text),body:='{"action":"refresh"}'::jsonb,timeout_milliseconds:=90000);
 end if;
 if not c.enabled then return;end if;
 -- Retry only a known pre-send media failure inside the original dispatch window.
 update public.ootd_threads_queue q set state='queued',error_code=null,ticket=null,dispatched_at=null,updated_at=now()
 where q.state='failed' and q.publish_attempts<3 and q.error_code='social_rendition_pending' and q.remote_id is null and q.content_kind in ('photo','reels')
 and q.slot<=now() and q.slot>now()-interval '15 minutes' and q.updated_at<now()-interval '1 minute'
 and (q.source='manual' or exists(select 1 from public.ootd_threads_strategy s where s.id and s.enabled and q.slot>=s.enabled_since and to_char(q.slot at time zone 'Asia/Jakarta','HH24:MI')=any(s.times)))
 and exists(select 1 from public.products p where p.id=q.product_id and p.status='active' and p.deleted_at is null and p.affiliate_url=q.affiliate_url)
 and cardinality(q.media_paths)>0 and not exists(select 1 from unnest(q.media_paths) x(path) where public.ootd_social_media_resolve(case when q.content_kind='reels' then 'product-videos' else 'fashion-images' end,x.path,case when q.content_kind='reels' then q.video_rendition_profile else 'feed' end) is null);

 select * into j from public.ootd_threads_queue where state='queued' and publish_attempts<3 and coalesce(publish_retry_at,slot)<=now() and slot<=now() and slot>now()-interval '15 minutes' and (dispatched_at is null or dispatched_at<now()-interval '3 minutes') order by slot limit 1 for update skip locked;
 if not found then return;end if;
 t:=gen_random_uuid();update public.ootd_threads_queue set ticket=t,dispatched_at=now() where id=j.id;
 perform net.http_post(url:='https://iwpnvfoyjxhgaiegnaza.supabase.co/functions/v1/ootd-social',headers:=jsonb_build_object('Content-Type','application/json','x-ootd-threads-ticket',t::text),body:='{"action":"publish"}'::jsonb,timeout_milliseconds:=120000);
end $function$
;


-- Reconciliation is separate from publish leases and never invokes a POST to a provider.
create table public.ootd_publication_recovery(
 provider text not null check(provider in ('meta','threads')),
 target uuid not null,
 source_version timestamptz not null,
 attempts integer not null default 0 check(attempts between 0 and 6),
 ticket uuid unique,
 dispatched_at timestamptz,
 claimed_at timestamptz,
 completed boolean not null default false,
 primary key(provider,target)
);
alter table public.ootd_publication_recovery enable row level security;
revoke all on public.ootd_publication_recovery from public,anon,authenticated,service_role;
grant select,update on public.ootd_publication_recovery to service_role;
create function ootd_private.publication_recovery_dispatch() returns void language plpgsql security invoker set search_path='' as $$
declare p text; j public.ootd_publication_recovery%rowtype; t uuid;
begin
 if not pg_try_advisory_xact_lock(20261207,1430) then return;end if;
 delete from public.ootd_publication_recovery r where r.source_version<now()-interval '48 hours';
 insert into public.ootd_publication_recovery(provider,target,source_version)
 select 'threads',q.id,q.updated_at from public.ootd_threads_queue q where q.state='uncertain' and q.updated_at>now()-interval '24 hours'
 union all select 'meta',q.queue_id,q.updated_at from public.ootd_social_publications q where q.state='uncertain' and q.updated_at>now()-interval '24 hours'
 on conflict(provider,target) do update set source_version=excluded.source_version,attempts=0,ticket=null,dispatched_at=null,claimed_at=null,completed=false
 where ootd_publication_recovery.source_version is distinct from excluded.source_version;
 foreach p in array array['meta','threads'] loop
  if p='meta' and not exists(select 1 from public.ootd_social_connection where id and state='valid' and (expires_at is null or expires_at>now()) and (data_expires_at is null or data_expires_at>now())) then continue;end if;
  if p='threads' and not exists(select 1 from public.ootd_threads_connection where id and state='valid' and expires_at>now()) then continue;end if;
  select r.* into j from public.ootd_publication_recovery r where r.provider=p and not r.completed and r.attempts<6
   and r.source_version>now()-interval '24 hours'
   and (r.dispatched_at is null or r.dispatched_at<=now()-interval '10 minutes')
   and ((p='threads' and exists(select 1 from public.ootd_threads_queue q where q.id=r.target and q.state='uncertain' and q.updated_at=r.source_version))
    or (p='meta' and exists(select 1 from public.ootd_social_publications q where q.queue_id=r.target and q.state='uncertain' and q.updated_at=r.source_version)))
   order by r.dispatched_at nulls first,r.source_version,r.target limit 1 for update of r skip locked;
  if not found then continue;end if;
  t:=gen_random_uuid();
  update public.ootd_publication_recovery set ticket=t,dispatched_at=now(),claimed_at=null,attempts=attempts+1 where provider=p and target=j.target;
  perform net.http_post(url:='https://iwpnvfoyjxhgaiegnaza.supabase.co/functions/v1/ootd-social',headers:=jsonb_build_object('Content-Type','application/json','x-ootd-recovery-ticket',t::text),body:='{}'::jsonb,timeout_milliseconds:=90000);
 end loop;
end $$;
create function public.ootd_publication_recovery_claim(p_ticket uuid) returns jsonb language plpgsql security invoker set search_path='' as $$
declare j public.ootd_publication_recovery%rowtype; rev bigint; item jsonb;
begin
 update public.ootd_publication_recovery set claimed_at=now() where ticket=p_ticket and not completed and claimed_at is null and dispatched_at>now()-interval '3 minutes' returning * into j;
 if not found then return null;end if;
 if j.provider='threads' then
  select revision into rev from public.ootd_threads_connection where id and state='valid' and expires_at>now();
  select jsonb_build_object('platform','threads','checkpoint',q.video_container_id) into item from public.ootd_threads_queue q where q.id=j.target and q.state='uncertain' and q.updated_at=j.source_version;
 else
  select revision into rev from public.ootd_social_connection where id and state='valid' and (expires_at is null or expires_at>now()) and (data_expires_at is null or data_expires_at>now());
  select jsonb_build_object('platform',q.platform,'checkpoint',case when q.platform='facebook_reels' then coalesce(q.remote_id,q.facebook_video_checkpoint) when q.platform like 'instagram_%' then q.instagram_container_id end) into item from public.ootd_social_publications q where q.queue_id=j.target and q.state='uncertain' and q.updated_at=j.source_version;
 end if;
 if rev is null or item is null then return null;end if;
 return item||jsonb_build_object('provider',j.provider,'revision',rev);
end $$;
create function public.ootd_publication_recovery_finish(p_ticket uuid,p_expected bigint,p_code text,p_remote text default null) returns boolean language plpgsql security invoker set search_path='' as $$
declare j public.ootd_publication_recovery%rowtype; rev bigint; done boolean;
begin
 if p_code is null or p_code not in ('container_finished','container_processing','container_expired','container_rejected','provider_published','provider_pending','provider_failed','manual_review','provider_unavailable') then return false;end if;
 if p_remote is not null and (p_code<>'provider_published' or p_remote!~'^[0-9]{1,100}$') then return false;end if;
 select * into j from public.ootd_publication_recovery where ticket=p_ticket and not completed and claimed_at is not null and dispatched_at>now()-interval '3 minutes' for update;
 if not found then return false;end if;
 if j.provider='threads' then
  select revision into rev from public.ootd_threads_connection where id for update;
  if rev is distinct from p_expected or p_remote is not null then return false;end if;
  update public.ootd_threads_queue set reconcile_code=p_code,reconcile_checked_at=now() where id=j.target and state='uncertain' and updated_at=j.source_version;
 else
  select revision into rev from public.ootd_social_connection where id for update;
  if rev is distinct from p_expected then return false;end if;
  if p_remote is not null then
   -- Only an exact, already-known Facebook video ID with a provider-confirmed published state
   -- can close an ambiguous send. Never attach a guessed ID or repeat a publish.
   if exists(select 1 from public.ootd_social_publications q where q.queue_id<>j.target and q.remote_id=p_remote) then return false;end if;
   update public.ootd_social_publications set state='published',remote_id=p_remote,published_at=coalesce(published_at,now()),error_code=null,reconcile_code=p_code,reconcile_checked_at=now(),updated_at=now()
   where queue_id=j.target and platform='facebook_reels' and state='uncertain' and updated_at=j.source_version and coalesce(remote_id,facebook_video_checkpoint)=p_remote;
  else
   update public.ootd_social_publications set reconcile_code=p_code,reconcile_checked_at=now() where queue_id=j.target and state='uncertain' and updated_at=j.source_version;
  end if;
 end if;
 done:=found;
 if not done then return false;end if;
 update public.ootd_publication_recovery set ticket=null,claimed_at=null,completed=p_code in ('container_expired','container_rejected','provider_published','provider_failed','manual_review') or attempts>=6 where provider=j.provider and target=j.target;
 return true;
end $$;
revoke all on function public.ootd_threads_retry_pre_send(uuid,text),public.ootd_publication_recovery_claim(uuid),public.ootd_publication_recovery_finish(uuid,bigint,text,text),ootd_private.publication_recovery_dispatch() from public,anon,authenticated,service_role;
grant execute on function public.ootd_threads_retry_pre_send(uuid,text),public.ootd_publication_recovery_claim(uuid),public.ootd_publication_recovery_finish(uuid,bigint,text,text) to service_role;
select cron.schedule('ootd-publication-recovery','*/10 * * * *','select ootd_private.publication_recovery_dispatch()');
