-- Keep original scheduled slots and receipts. Explicit, service-authorized recovery uses a separate bounded due time.
ALTER TABLE public.ootd_social_publications ADD COLUMN recovery_slot timestamptz;
ALTER TABLE public.ootd_threads_queue ADD COLUMN recovery_slot timestamptz;
ALTER TABLE public.ootd_social_publications DROP CONSTRAINT ootd_instagram_container_checkpoint_check;
ALTER TABLE public.ootd_social_publications ADD CONSTRAINT ootd_instagram_container_checkpoint_check CHECK ((((instagram_container_id IS NULL) AND (instagram_container_asset IS NULL) AND (instagram_container_children IS NULL)) OR ((platform = ANY (ARRAY['instagram_reels'::text, 'instagram_feed'::text])) AND (instagram_container_asset IS NOT NULL) AND ((instagram_container_id IS NULL) OR (instagram_container_id ~ '^[0-9_]{1,100}$'::text)) AND ((instagram_container_id IS NOT NULL) OR (instagram_container_children IS NOT NULL)) AND (((platform = 'instagram_reels'::text) AND (instagram_container_children IS NULL) AND (instagram_container_asset ~ '^/storage/v1/object/sign/ootd-social-media/[a-f0-9-]{36}/[a-f0-9-]{36}\.mp4$'::text)) OR ((platform = 'instagram_feed'::text) AND ((instagram_container_asset ~ '^/storage/v1/object/sign/ootd-social-media/[a-f0-9-]{36}/[a-f0-9-]{36}\.jpg(,/storage/v1/object/sign/ootd-social-media/[a-f0-9-]{36}/[a-f0-9-]{36}\.jpg){0,9}$'::text) OR ((instagram_container_children IS NULL) AND ((instagram_container_asset = (('/storage/v1/object/sign/ootd-instagram-editorial/'::text || (queue_id)::text) || '.jpg'::text)) OR instagram_container_asset ~ ('^/storage/v1/object/sign/ootd-instagram-editorial/' || queue_id::text || '/[a-f0-9-]{36}\.jpg$')))))) AND ((instagram_container_children IS NULL) OR ((platform = 'instagram_feed'::text) AND ((cardinality(instagram_container_children) >= 1) AND (cardinality(instagram_container_children) <= 10)) AND (array_position(instagram_container_children, NULL::text) IS NULL) AND (array_to_string(instagram_container_children, ','::text) ~ '^[0-9_]{1,100}(,[0-9_]{1,100}){0,9}$'::text))))));
CREATE OR REPLACE FUNCTION ootd_private.social_publication_eligible(q ootd_social_queue)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare cfg public.ootd_social_settings%rowtype; since timestamptz;
begin
 select enabled_since into since from public.ootd_social_publish_control where id;
 select * into cfg from public.ootd_social_settings where id;
 return coalesce(since is not null and cfg.enabled and q.slot>=since and q.slot<=now()
  and (q.slot>now()-interval '15 minutes' OR EXISTS(SELECT 1 FROM public.ootd_social_publications p WHERE p.queue_id=q.id AND p.draft_revision=q.revision AND p.recovery_slot<=now() AND p.recovery_slot>now()-interval '15 minutes' AND p.state IN ('queued','retry','preparing') AND p.remote_id IS NULL)) and q.state='draft' and q.archived_at is null
  and (case when q.editorial and q.platform='instagram_feed' then exists(select 1 from public.ootd_instagram_editorial_settings e join public.ootd_instagram_editorial_jobs j on j.queue_id=q.id where e.id and e.enabled and j.state='ready' and q.slot=j.slot and q.slot>=e.enabled_since and to_char(q.slot at time zone 'Asia/Jakarta','HH24:MI')=any(e.times) and not exists(select 1 from ootd_private.social_calendar_slots(cfg,q.slot at time zone 'Asia/Jakarta') r where r->>'channel'='instagram')) when q.editorial then exists(select 1 from public.ootd_facebook_editorial_settings e join public.ootd_facebook_editorial_jobs j on j.queue_id=q.id where e.id and e.enabled and j.state='ready' and q.slot=j.slot and q.slot>=e.enabled_since and to_char(q.slot at time zone 'Asia/Jakarta','HH24:MI')=any(e.times) and not exists(select 1 from ootd_private.social_calendar_slots(cfg,q.slot at time zone 'Asia/Jakarta') r where r->>'channel'='facebook')) else ootd_private.social_draft_matches(cfg,q) end)
  and exists(select 1 from public.ootd_social_connection c where c.id and c.state='valid'
    and (c.expires_at is null or c.expires_at>now()) and (c.data_expires_at is null or c.data_expires_at>now()))
  and (case when q.editorial and q.platform='instagram_feed' then q.content_kind='photo' and q.product_id is null and q.affiliate_url='' and cardinality(q.media_paths)=1 and ootd_private.editorial_asset_current(q) and cardinality(q.comment_hashtags)=0 and length(q.caption) between 60 and 600 and q.caption!~*'(https?://|www\.|#)' and exists(select 1 from storage.objects o where o.bucket_id='ootd-instagram-editorial' and o.name=q.media_paths[1]) when q.editorial and q.platform='facebook_feed' then q.content_kind='photo' and q.product_id is null and q.affiliate_url='' and cardinality(q.media_paths)=1 and ootd_private.editorial_asset_current(q) and cardinality(q.comment_hashtags)=0 and length(q.caption) between 60 and 600 and q.caption!~*'(https?://|www\\.|#)' and exists(select 1 from storage.objects o where o.bucket_id='ootd-instagram-editorial' and o.name=q.media_paths[1]) and exists(select 1 from public.ootd_facebook_editorial_settings e where e.id and e.enabled and cardinality(e.times)=3 and to_char(q.slot at time zone 'Asia/Jakarta','HH24:MI')=e.times[3]) when q.editorial then q.platform='facebook_text' and q.content_kind='text' and q.product_id is null and q.affiliate_url='' and cardinality(q.media_paths)=0 and cardinality(q.comment_hashtags)=0 and length(q.caption) between 60 and 600 and q.caption!~*'(https?://|www\.|#)' else exists(select 1 from public.products p where p.id=q.product_id and p.status='active' and p.deleted_at is null and p.affiliate_url=q.affiliate_url) end),false);
end $function$
;
CREATE OR REPLACE FUNCTION public.ootd_social_publish_tick()
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
 where state in ('queued','retry') and coalesce(recovery_slot,slot)<=now()-interval '15 minutes';
 update public.ootd_social_publications set comment_state='uncertain',updated_at=now()
 where comment_state='pending' and updated_at<now()-interval '5 minutes';
 update public.ootd_social_publications set link_comment_state='uncertain',link_comment_updated_at=now() where link_comment_state='pending' and link_comment_updated_at<now()-interval '5 minutes';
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
end $function$
;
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
 where state='preparing' and publish_attempts<3 and updated_at<now()-interval '5 minutes' and content_kind='reels' and (video_container_id is not null or slot>now()) and remote_id is null and coalesce(recovery_slot,slot)>now()-interval '15 minutes';
 update public.ootd_threads_queue set state='failed',error_code='prepare_timeout',updated_at=now() where state='preparing' and updated_at<now()-interval '5 minutes';
 update public.ootd_threads_queue set state='failed',error_code='window_expired',updated_at=now() where state='queued' and coalesce(recovery_slot,slot)<=now()-interval '15 minutes';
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
 and q.slot<=now() and coalesce(q.recovery_slot,q.slot)>now()-interval '15 minutes' and q.updated_at<now()-interval '1 minute'
 and (q.source='manual' or exists(select 1 from public.ootd_threads_strategy s where s.id and s.enabled and q.slot>=s.enabled_since and to_char(q.slot at time zone 'Asia/Jakarta','HH24:MI')=any(s.times)))
 and exists(select 1 from public.products p where p.id=q.product_id and p.status='active' and p.deleted_at is null and p.affiliate_url=q.affiliate_url)
 and cardinality(q.media_paths)>0 and not exists(select 1 from unnest(q.media_paths) x(path) where public.ootd_social_media_resolve(case when q.content_kind='reels' then 'product-videos' else 'fashion-images' end,x.path,case when q.content_kind='reels' then q.video_rendition_profile else 'feed' end) is null);

 select * into j from public.ootd_threads_queue where state='queued' and publish_attempts<3 and
 ((coalesce(recovery_slot,slot)<=now() and coalesce(publish_retry_at,recovery_slot,slot)<=now() and coalesce(recovery_slot,slot)>now()-interval '15 minutes')
 or (content_kind='reels' and slot>now() and slot<=now()+interval '25 minutes' and video_prepared_at is null and video_prepare_attempts<5 and coalesce(publish_retry_at,slot-interval '25 minutes')<=now()))
 and (dispatched_at is null or dispatched_at<now()-interval '3 minutes') order by (slot>now()),slot limit 1 for update skip locked;
 if not found then return;end if;
 t:=gen_random_uuid();update public.ootd_threads_queue set ticket=t,dispatched_at=now() where id=j.id;
 perform net.http_post(url:='https://iwpnvfoyjxhgaiegnaza.supabase.co/functions/v1/ootd-social',headers:=jsonb_build_object('Content-Type','application/json','x-ootd-threads-ticket',t::text),body:='{"action":"publish"}'::jsonb,timeout_milliseconds:=120000);
end $function$
;
CREATE OR REPLACE FUNCTION public.ootd_threads_claim(run_ticket uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare j public.ootd_threads_queue%rowtype;
begin
 update public.ootd_threads_queue q set state='preparing',publish_attempts=publish_attempts+case when coalesce(recovery_slot,slot)<=now() then 1 else 0 end,
 video_prepare_attempts=video_prepare_attempts+case when coalesce(recovery_slot,slot)>now() then 1 else 0 end,publish_retry_at=null,updated_at=now()
 where ticket=run_ticket and state='queued' and publish_attempts<3
 and ((coalesce(recovery_slot,slot)<=now() and coalesce(publish_retry_at,recovery_slot,slot)<=now() and coalesce(recovery_slot,slot)>now()-interval '15 minutes')
 or (content_kind='reels' and slot>now() and slot<=now()+interval '25 minutes' and video_prepared_at is null and video_prepare_attempts<5 and coalesce(publish_retry_at,slot-interval '25 minutes')<=now()))
 and dispatched_at>now()-interval '3 minutes'
 and exists(select 1 from public.ootd_threads_connection c where c.id and c.enabled and c.state='valid' and c.expires_at>now())
 returning * into j;
 if not found then return null;end if;
 return to_jsonb(j)||jsonb_build_object('prewarm',j.slot>now());
end $function$
;
CREATE OR REPLACE FUNCTION public.ootd_threads_begin(run_ticket uuid, expected bigint)
 RETURNS boolean
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
 perform 1 from public.ootd_threads_connection where id and enabled and state='valid' and expires_at>now() and revision=expected for update;
 if not found then return false;end if;
 update public.ootd_threads_queue q set state='sending',updated_at=now() where ticket=run_ticket and state='preparing' and coalesce(q.recovery_slot,q.slot)<=now() and coalesce(q.recovery_slot,q.slot)>now()-interval '15 minutes'
 and (q.source='manual' or exists(select 1 from public.ootd_threads_strategy s where s.id and s.enabled and q.slot>=s.enabled_since and to_char(q.slot at time zone 'Asia/Jakarta','HH24:MI')=any(s.times)))
 and ((q.source='auto' and q.style in ('conversation','education','interaction') and q.product_id is null and q.affiliate_url='' and q.content_kind='text' and cardinality(q.media_paths)=0 and q.caption!~*'(https?://|www\.|#afiliasi)') or exists(select 1 from public.products p where p.id=q.product_id and p.status='active' and p.deleted_at is null and p.affiliate_url=q.affiliate_url));
 return found;
end $function$
;
CREATE OR REPLACE FUNCTION public.ootd_threads_retry_pre_send(run_ticket uuid, reason text)
 RETURNS boolean
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
 if reason is null or not (reason in ('threads_container_processing','threads_network_error','threads_response_invalid','threads_http_429') or reason ~ '^threads_http_5[0-9]{2}$') then return false;end if;
 update public.ootd_threads_queue q set state='queued',error_code=reason,ticket=null,dispatched_at=null,publish_retry_at=now()+make_interval(mins=>greatest(1,publish_attempts)),updated_at=now()
 where q.ticket=run_ticket and q.state='preparing' and q.remote_id is null and q.publish_attempts<3
 and now()+make_interval(mins=>greatest(1,publish_attempts))<coalesce(q.recovery_slot,q.slot)+interval '15 minutes';
 return found;
end $function$
;
-- No new public RPC or access grants. Recovery times are written by the service operator only.
