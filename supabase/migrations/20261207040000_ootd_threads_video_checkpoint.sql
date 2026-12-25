-- Durable pre-send Threads video checkpoint; never requeue sending/uncertain/published.
alter table public.ootd_threads_queue
 add column video_container_id text,
 add column video_container_fingerprint text,
 add constraint ootd_threads_video_checkpoint_valid check (
 (video_container_id is null and video_container_fingerprint is null) or
 (content_kind='reels' and video_container_id is not null and video_container_id ~ '^[0-9]{1,100}$'
 and video_container_fingerprint is not null and video_container_fingerprint ~ '^[0-9a-f]{64}$'));

create function public.ootd_threads_save_video_container(run_ticket uuid,container_id text,fingerprint text)
 returns boolean language plpgsql security invoker set search_path='' as $$
begin
 if container_id is null or container_id !~ '^[0-9]{1,100}$' or fingerprint is null or fingerprint !~ '^[0-9a-f]{64}$' then return false;end if;
 update public.ootd_threads_queue q set video_container_id=container_id,video_container_fingerprint=fingerprint,updated_at=now()
 where q.ticket=run_ticket and q.state='preparing' and q.content_kind='reels' and q.remote_id is null
 and q.slot>now()-interval '15 minutes' and q.video_container_id is null;
 return found;
end $$;

create function public.ootd_threads_defer_video_container(run_ticket uuid,container_id text)
 returns boolean language plpgsql security invoker set search_path='' as $$
begin
 update public.ootd_threads_queue q set state='queued',error_code='threads_container_processing',ticket=null,dispatched_at=null,updated_at=now()
 where q.ticket=run_ticket and q.state='preparing' and q.content_kind='reels' and q.remote_id is null
 and q.video_container_id=container_id and q.slot>now()-interval '15 minutes';
 return found;
end $$;
revoke all on function public.ootd_threads_save_video_container(uuid,text,text),public.ootd_threads_defer_video_container(uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.ootd_threads_save_video_container(uuid,text,text),public.ootd_threads_defer_video_container(uuid,text) to service_role;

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
 where state='preparing' and updated_at<now()-interval '5 minutes' and content_kind='reels' and video_container_id is not null and remote_id is null and slot>now()-interval '15 minutes';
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
 where q.state='failed' and q.error_code='social_rendition_pending' and q.remote_id is null and q.content_kind in ('photo','reels')
 and q.slot<=now() and q.slot>now()-interval '15 minutes' and q.updated_at<now()-interval '1 minute'
 and (q.source='manual' or exists(select 1 from public.ootd_threads_strategy s where s.id and s.enabled and q.slot>=s.enabled_since and to_char(q.slot at time zone 'Asia/Jakarta','HH24:MI')=any(s.times)))
 and exists(select 1 from public.products p where p.id=q.product_id and p.status='active' and p.deleted_at is null and p.affiliate_url=q.affiliate_url)
 and cardinality(q.media_paths)>0 and not exists(select 1 from unnest(q.media_paths) x(path) where public.ootd_social_media_resolve(case when q.content_kind='reels' then 'product-videos' else 'fashion-images' end,x.path,case when q.content_kind='reels' then 'reels' else 'feed' end) is null);

 select * into j from public.ootd_threads_queue where state='queued' and slot<=now() and slot>now()-interval '15 minutes' and (dispatched_at is null or dispatched_at<now()-interval '3 minutes') order by slot limit 1 for update skip locked;
 if not found then return;end if;
 t:=gen_random_uuid();update public.ootd_threads_queue set ticket=t,dispatched_at=now() where id=j.id;
 perform net.http_post(url:='https://iwpnvfoyjxhgaiegnaza.supabase.co/functions/v1/ootd-social',headers:=jsonb_build_object('Content-Type','application/json','x-ootd-threads-ticket',t::text),body:='{"action":"publish"}'::jsonb,timeout_milliseconds:=120000);
end $function$
;
