-- Allow explicitly labelled, validated offline editorial copy, never masquerade as AI.
alter table public.ootd_facebook_editorial_jobs drop constraint ootd_facebook_editorial_jobs_provider_check, add constraint ootd_facebook_editorial_jobs_provider_check check(provider in ('openai','gemini','template'));
CREATE OR REPLACE FUNCTION public.ootd_facebook_editorial_tick()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare cfg public.ootd_social_settings%rowtype; e public.ootd_facebook_editorial_settings%rowtype; j public.ootd_facebook_editorial_jobs%rowtype; p record; t uuid; local_now timestamp:=now() at time zone 'Asia/Jakarta';
begin
 if not pg_try_advisory_xact_lock(704481122::bigint) then return;end if;
 update public.ootd_facebook_editorial_jobs set state='failed',error_code='generation_window_expired' where state='generating' and (slot<=now() or (attempts>=2 and dispatched_at<now()-interval '5 minutes'));
 select * into cfg from public.ootd_social_settings where id;
 select * into e from public.ootd_facebook_editorial_settings where id;
 if not e.enabled or not cfg.enabled or not exists(select 1 from public.ootd_social_connection c where c.id and c.state='valid' and (c.expires_at is null or c.expires_at>now()) and (c.data_expires_at is null or c.data_expires_at>now())) then return;end if;
 for p in select (d.day::date+s.tm::time) as local_slot,s.i::int as idx from generate_series(date_trunc('day',local_now),date_trunc('day',local_now+interval '72 hours'),interval '1 day') d(day) cross join unnest(e.times) with ordinality s(tm,i) where d.day::date+s.tm::time>local_now+interval '2 minutes' and d.day::date+s.tm::time<=local_now+interval '72 hours' order by 1 loop
  if exists(select 1 from ootd_private.social_calendar_slots(cfg,p.local_slot) r where r->>'channel'='facebook') or exists(select 1 from public.ootd_social_queue q where q.platform like 'facebook_%' and q.slot=p.local_slot at time zone 'Asia/Jakarta') then continue;end if;
  insert into public.ootd_facebook_editorial_jobs(slot,style) values(p.local_slot at time zone 'Asia/Jakarta',(array['education','conversation','inspiration','interaction','education','inspiration','conversation'])[1+mod((p.local_slot::date-date '2026-01-01')*cardinality(e.times)+p.idx-1,7)]) on conflict(slot) do nothing;
 end loop;
 select * into j from public.ootd_facebook_editorial_jobs where state='generating' and attempts<2 and slot>now() and (dispatched_at is null or dispatched_at<now()-interval '5 minutes') order by slot limit 1 for update skip locked;
 if not found then return;end if;
 t:=gen_random_uuid();
 update public.ootd_facebook_editorial_jobs set ticket=t,dispatched_at=now(),claimed_at=null,attempts=attempts+1 where slot=j.slot;
 perform net.http_post(url:='https://iwpnvfoyjxhgaiegnaza.supabase.co/functions/v1/ootd-caption',headers:=jsonb_build_object('Content-Type','application/json','x-ootd-facebook-editorial-ticket',t::text),body:='{}'::jsonb,timeout_milliseconds:=90000);
end $function$
;
CREATE OR REPLACE FUNCTION public.ootd_facebook_editorial_finish(run_ticket uuid, body text, ai_provider text, reason text)
 RETURNS boolean
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare j public.ootd_facebook_editorial_jobs%rowtype; cfg public.ootd_social_settings%rowtype; qid uuid;
begin
 perform pg_advisory_xact_lock(704481122::bigint);
 select * into j from public.ootd_facebook_editorial_jobs where ticket=run_ticket and state='generating' and claimed_at is not null for update;
 if not found then return false;end if;
 if body is null then update public.ootd_facebook_editorial_jobs set state=case when attempts>=2 then 'failed' else 'generating' end,error_code=coalesce(reason,'generation_failed') where slot=j.slot;return true;end if;
 if ai_provider is null or ai_provider not in ('openai','gemini','template') or length(body) not between 60 and 600 or body~*'(https?://|www\.|#)' or j.slot<=now() or not exists(select 1 from public.ootd_facebook_editorial_settings e where e.id and e.enabled and to_char(j.slot at time zone 'Asia/Jakarta','HH24:MI')=any(e.times)) then return false;end if;
 select * into cfg from public.ootd_social_settings where id;
 if not cfg.enabled or exists(select 1 from ootd_private.social_calendar_slots(cfg,j.slot at time zone 'Asia/Jakarta') r where r->>'channel'='facebook') or exists(select 1 from public.ootd_social_queue q where q.platform like 'facebook_%' and q.slot=j.slot) then update public.ootd_facebook_editorial_jobs set state='cancelled',error_code='slot_conflict' where slot=j.slot;return false;end if;
 if exists(select 1 from public.ootd_social_queue q where q.editorial and lower(regexp_replace(q.caption,'[[:space:]]+',' ','g'))=lower(regexp_replace(body,'[[:space:]]+',' ','g'))) or exists(select 1 from public.ootd_threads_queue q where lower(regexp_replace(q.caption,'[[:space:]]+',' ','g'))=lower(regexp_replace(body,'[[:space:]]+',' ','g'))) then update public.ootd_facebook_editorial_jobs set state=case when attempts>=2 then 'failed' else 'generating' end,error_code='duplicate_caption' where slot=j.slot;return false;end if;
 insert into public.ootd_social_queue(platform,slot,product_name,caption,affiliate_url,content_kind,editorial,edited_at) values('facebook_text',j.slot,'Branding OOTD',body,'','text',true,now()) returning id into qid;
 update public.ootd_facebook_editorial_jobs set queue_id=qid,state='ready',provider=ai_provider,error_code=null,ticket=null where slot=j.slot;
 return true;
end $function$
;

