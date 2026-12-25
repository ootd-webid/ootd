-- Prepare video containers ahead of their immutable publication slot. No early public send.
-- Deploy the updated ootd-social worker before applying this migration.
alter table public.ootd_threads_queue
 add column video_prepare_attempts integer not null default 0 check(video_prepare_attempts between 0 and 5),
 add column video_prepared_at timestamptz;
CREATE OR REPLACE FUNCTION public.ootd_threads_claim(run_ticket uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare j public.ootd_threads_queue%rowtype;
begin
 update public.ootd_threads_queue q set state='preparing',publish_attempts=publish_attempts+case when slot<=now() then 1 else 0 end,
 video_prepare_attempts=video_prepare_attempts+case when slot>now() then 1 else 0 end,publish_retry_at=null,updated_at=now()
 where ticket=run_ticket and state='queued' and publish_attempts<3
 and ((slot<=now() and coalesce(publish_retry_at,slot)<=now() and slot>now()-interval '15 minutes')
 or (content_kind='reels' and slot>now() and slot<=now()+interval '25 minutes' and video_prepared_at is null and video_prepare_attempts<5 and coalesce(publish_retry_at,slot-interval '25 minutes')<=now()))
 and dispatched_at>now()-interval '3 minutes'
 and exists(select 1 from public.ootd_threads_connection c where c.id and c.enabled and c.state='valid' and c.expires_at>now())
 returning * into j;
 if not found then return null;end if;
 return to_jsonb(j)||jsonb_build_object('prewarm',j.slot>now());
end $function$;
CREATE OR REPLACE FUNCTION public.ootd_threads_begin(run_ticket uuid, expected bigint)
 RETURNS boolean
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
 perform 1 from public.ootd_threads_connection where id and enabled and state='valid' and expires_at>now() and revision=expected for update;
 if not found then return false;end if;
 update public.ootd_threads_queue q set state='sending',updated_at=now() where ticket=run_ticket and state='preparing' and slot<=now() and slot>now()-interval '15 minutes'
 and (q.source='manual' or exists(select 1 from public.ootd_threads_strategy s where s.id and s.enabled and q.slot>=s.enabled_since and to_char(q.slot at time zone 'Asia/Jakarta','HH24:MI')=any(s.times)))
 and ((q.source='auto' and q.style in ('conversation','education','interaction') and q.product_id is null and q.affiliate_url='' and q.content_kind='text' and cardinality(q.media_paths)=0 and q.caption!~*'(https?://|www\.|#afiliasi)') or exists(select 1 from public.products p where p.id=q.product_id and p.status='active' and p.deleted_at is null and p.affiliate_url=q.affiliate_url));
 return found;
end $function$;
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
 where state='preparing' and publish_attempts<3 and updated_at<now()-interval '5 minutes' and content_kind='reels' and (video_container_id is not null or slot>now()) and remote_id is null and slot>now()-interval '15 minutes';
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

 select * into j from public.ootd_threads_queue where state='queued' and publish_attempts<3 and
 ((slot<=now() and coalesce(publish_retry_at,slot)<=now() and slot>now()-interval '15 minutes')
 or (content_kind='reels' and slot>now() and slot<=now()+interval '25 minutes' and video_prepared_at is null and video_prepare_attempts<5 and coalesce(publish_retry_at,slot-interval '25 minutes')<=now()))
 and (dispatched_at is null or dispatched_at<now()-interval '3 minutes') order by (slot>now()),slot limit 1 for update skip locked;
 if not found then return;end if;
 t:=gen_random_uuid();update public.ootd_threads_queue set ticket=t,dispatched_at=now() where id=j.id;
 perform net.http_post(url:='https://iwpnvfoyjxhgaiegnaza.supabase.co/functions/v1/ootd-social',headers:=jsonb_build_object('Content-Type','application/json','x-ootd-threads-ticket',t::text),body:='{"action":"publish"}'::jsonb,timeout_milliseconds:=120000);
end $function$;

create function public.ootd_threads_finish_prewarm(run_ticket uuid, ready boolean, reason text default null)
returns boolean language plpgsql security invoker set search_path='' as $prewarm$
begin
 if ready is null or (reason is not null and reason !~ '^[a-z0-9_]{1,80}$') then return false;end if;
 update public.ootd_threads_queue q set state='queued',ticket=null,dispatched_at=null,
  video_prepared_at=case when ready then now() else null end,
  error_code=case when ready then null else coalesce(reason,'threads_container_processing') end,
  publish_retry_at=case when ready then q.slot else least(q.slot,now()+interval '2 minutes') end,updated_at=now()
 where q.ticket=run_ticket and q.state='preparing' and q.content_kind='reels' and q.remote_id is null
 and q.video_prepare_attempts>0 and q.slot>now()-interval '15 minutes'
 and (not ready or q.video_container_id is not null);
 return found;
end $prewarm$;
revoke all on function public.ootd_threads_finish_prewarm(uuid,boolean,text) from public,anon,authenticated,service_role;
grant execute on function public.ootd_threads_finish_prewarm(uuid,boolean,text) to service_role;
