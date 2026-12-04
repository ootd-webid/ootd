CREATE OR REPLACE FUNCTION public.ootd_facebook_editorial_finish(run_ticket uuid, body text, ai_provider text, reason text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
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
revoke all on function public.ootd_facebook_editorial_finish(uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.ootd_facebook_editorial_finish(uuid,text,text,text) to service_role;

