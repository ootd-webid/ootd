-- Threads media policy: original catalog primary image only; reserve text/link slot.
create function ootd_private.threads_primary_photo(target uuid) returns text language sql stable set search_path='' as $$
 select i.url from public.product_images i where i.product_id=target and coalesce(i.alt,'') not like 'Visual AI:%'
 and exists(select 1 from storage.objects o where o.bucket_id='fashion-images' and o.name=i.url)
 order by i.position,i.id limit 1
$$;
revoke all on function ootd_private.threads_primary_photo(uuid) from public,anon,authenticated;
grant execute on function ootd_private.threads_primary_photo(uuid) to service_role;
CREATE OR REPLACE FUNCTION public.ootd_threads_plan_tick()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare cfg public.ootd_threads_strategy%rowtype; planned record; p public.products%rowtype; sty text; j public.ootd_threads_queue%rowtype; t uuid; path text; photo_path text; kind text; local_now timestamp:=now() at time zone 'Asia/Jakarta';
begin
 if not pg_try_advisory_xact_lock(704481124::bigint) then return;end if;
 update public.ootd_threads_queue set state='failed',error_code='generation_window_expired',updated_at=now() where state='generating' and (slot<=now() or (generation_attempts>=2 and generation_started_at<now()-interval '5 minutes'));
 select * into cfg from public.ootd_threads_strategy where id;
 if not cfg.enabled or not exists(select 1 from public.ootd_threads_connection where id and state='valid' and expires_at>now()) then return;end if;
 for planned in select d.day::date as day,s.idx::integer as idx,(d.day::date+s.t::time) at time zone 'Asia/Jakarta' as slot from generate_series(date_trunc('day',local_now),date_trunc('day',local_now+interval '72 hours'),interval '1 day') d(day) cross join unnest(cfg.times) with ordinality s(t,idx) where (d.day::date+s.t::time)>local_now+interval '2 minutes' and (d.day::date+s.t::time)<=local_now+interval '72 hours' order by 3 loop
  if exists(select 1 from public.ootd_threads_queue where slot=planned.slot) then continue;end if;
  sty:=public.ootd_threads_style(planned.day,planned.idx,cardinality(cfg.times));
  if sty in ('soft','direct') then
   select pr.* into p from public.products pr where pr.status='active' and pr.deleted_at is null and pr.affiliate_url~'^https://' order by case when extract(isodow from planned.day) not in (1,4) then ootd_private.content_priority((select c.slug from public.categories c where c.id=pr.category_id),planned.day) else 0 end desc, (select max(q.slot) from public.ootd_threads_queue q where q.product_id=pr.id and q.state not in ('failed','cancelled')) nulls first,pr.created_at desc,pr.id limit 1;
   if not found then continue;end if;
   path:=null;kind:='text';
   if not (cardinality(cfg.times)=5 and planned.idx=3) then
   -- Original primary catalog image only. Do not choose an AI cover or video.
   path:=ootd_private.threads_primary_photo(p.id);
   if path is not null then kind:='photo';end if;
   end if; -- Fifth-slot strategy reserves ordinal 3 for text plus affiliate link.
   insert into public.ootd_threads_queue(slot,product_id,product_name,affiliate_url,caption,topic,content_kind,media_paths,state,source,style) values(planned.slot,p.id,p.name,p.affiliate_url,'Menyiapkan caption','OOTD Indonesia',kind,case when path is null then array[]::text[] else array[path] end,'generating','auto',sty) on conflict(slot) do nothing;
  else
   insert into public.ootd_threads_queue(slot,product_name,affiliate_url,caption,topic,content_kind,state,source,style) values(planned.slot,'Inspirasi fashion','','Menyiapkan caption','OOTD Indonesia','text','generating','auto',sty) on conflict(slot) do nothing;
  end if;
 end loop;
 select * into j from public.ootd_threads_queue where state='generating' and source='auto' and generation_attempts<2 and slot>now() and (dispatched_at is null or dispatched_at<now()-interval '5 minutes') order by slot limit 1 for update skip locked;
 if not found then return;end if;
 t:=gen_random_uuid();
 update public.ootd_threads_queue set ticket=t,dispatched_at=now(),generation_started_at=null,generation_attempts=generation_attempts+1,updated_at=now() where id=j.id;
 perform net.http_post(url:='https://iwpnvfoyjxhgaiegnaza.supabase.co/functions/v1/ootd-caption',headers:=jsonb_build_object('Content-Type','application/json','x-ootd-threads-generation-ticket',t::text),body:='{}'::jsonb,timeout_milliseconds:=90000);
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
 where ticket=run_ticket and state='queued' and content_kind<>'reels' and publish_attempts<3
 and ((coalesce(recovery_slot,slot)<=now() and coalesce(publish_retry_at,recovery_slot,slot)<=now() and coalesce(recovery_slot,slot)>now()-interval '15 minutes')
 or (content_kind='reels' and slot>now() and slot<=now()+interval '25 minutes' and video_prepared_at is null and video_prepare_attempts<5 and coalesce(publish_retry_at,slot-interval '25 minutes')<=now()))
 and dispatched_at>now()-interval '3 minutes'
 and exists(select 1 from public.ootd_threads_connection c where c.id and c.enabled and c.state='valid' and c.expires_at>now())
 returning * into j;
 if not found then return null;end if;
 return to_jsonb(j)||jsonb_build_object('prewarm',j.slot>now());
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

 select * into j from public.ootd_threads_queue where state='queued' and content_kind<>'reels' and publish_attempts<3 and
 ((coalesce(recovery_slot,slot)<=now() and coalesce(publish_retry_at,recovery_slot,slot)<=now() and coalesce(recovery_slot,slot)>now()-interval '15 minutes')
 or (content_kind='reels' and slot>now() and slot<=now()+interval '25 minutes' and video_prepared_at is null and video_prepare_attempts<5 and coalesce(publish_retry_at,slot-interval '25 minutes')<=now()))
 and (dispatched_at is null or dispatched_at<now()-interval '3 minutes') order by (slot>now()),slot limit 1 for update skip locked;
 if not found then return;end if;
 t:=gen_random_uuid();update public.ootd_threads_queue set ticket=t,dispatched_at=now() where id=j.id;
 perform net.http_post(url:='https://iwpnvfoyjxhgaiegnaza.supabase.co/functions/v1/ootd-social',headers:=jsonb_build_object('Content-Type','application/json','x-ootd-threads-ticket',t::text),body:='{"action":"publish"}'::jsonb,timeout_milliseconds:=120000);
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
 update public.ootd_threads_queue q set state='sending',updated_at=now() where ticket=run_ticket and state='preparing' and q.content_kind<>'reels' and coalesce(q.recovery_slot,q.slot)<=now() and coalesce(q.recovery_slot,q.slot)>now()-interval '15 minutes'
 and (q.source='manual' or exists(select 1 from public.ootd_threads_strategy s where s.id and s.enabled and q.slot>=s.enabled_since and to_char(q.slot at time zone 'Asia/Jakarta','HH24:MI')=any(s.times)))
 and ((q.source='auto' and q.style in ('conversation','education','interaction') and q.product_id is null and q.affiliate_url='' and q.content_kind='text' and cardinality(q.media_paths)=0 and q.caption!~*'(https?://|www\.|#afiliasi)') or exists(select 1 from public.products p where p.id=q.product_id and p.status='active' and p.deleted_at is null and p.affiliate_url=q.affiliate_url));
 return found;
end $function$
;
-- Convert only untouched future sends. Published/uncertain history is immutable.
select pg_advisory_xact_lock(704481123::bigint);
select pg_advisory_xact_lock(704481124::bigint);
update public.ootd_threads_queue q set content_kind='photo',media_paths=array[ootd_private.threads_primary_photo(q.product_id)],updated_at=now()
where q.source='auto' and q.state in ('queued','generating') and q.slot>now() and q.content_kind in ('reels','photo')
 and q.remote_id is null and q.ticket is null and q.publish_attempts=0 and q.video_prepare_attempts=0 and q.video_container_id is null
 and ootd_private.threads_primary_photo(q.product_id) is not null
 and q.media_paths is distinct from array[ootd_private.threads_primary_photo(q.product_id)];
-- A missing original image should not stall the schedule.
update public.ootd_threads_queue q set content_kind='text',media_paths='{}'::text[],updated_at=now()
where q.source='auto' and q.state in ('queued','generating') and q.slot>now() and q.content_kind in ('reels','photo') and q.remote_id is null and q.ticket is null and q.publish_attempts=0 and q.video_prepare_attempts=0 and q.video_container_id is null and ootd_private.threads_primary_photo(q.product_id) is null;
