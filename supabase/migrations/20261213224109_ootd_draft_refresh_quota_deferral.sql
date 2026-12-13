-- Advisory gate; reserve normal publishing capacity without consuming quota.
CREATE FUNCTION ootd_private.draft_refresh_budget_available(kind_value text)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path TO ''
AS $$
 SELECT coalesce((SELECT b.blocked_until<=now()
  AND (b.day<>(now() at time zone 'America/Los_Angeles')::date OR
   (b.daily_count<=100-(case when kind_value='threads' then 4 when kind_value='journal' then 3 else 2 end)
    AND CASE WHEN kind_value='journal' THEN b.journal_count<=13 WHEN kind_value='threads' THEN b.automation_count<=28 ELSE b.automation_count<=30 END))
  AND (b.minute_start<>date_trunc('minute',now()) OR (b.minute_count<=3 AND b.automation_minute_count<=1))
 FROM public.ootd_ai_global_budget b WHERE b.id AND kind_value IN ('commercial','editorial','threads','journal')),false)
$$;
REVOKE ALL ON FUNCTION ootd_private.draft_refresh_budget_available(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION ootd_private.draft_refresh_budget_available(text) TO service_role;
create or replace function ootd_private.draft_refresh_tick() returns bigint language plpgsql security invoker set search_path='' as $tick$
declare j public.ootd_draft_refresh_jobs%rowtype; request_id bigint;
begin
 if not pg_try_advisory_xact_lock(704481146::bigint) then return null;end if;
 update public.ootd_draft_refresh_jobs set state='cancelled',ticket=null,finished_at=now(),reason='preparation_deadline' where state in ('queued','generating','candidate') and slot<=now()+interval '6 hours';
 update public.ootd_draft_refresh_jobs set state=case when attempts<2 then 'queued' else 'failed' end,ticket=null,claimed_at=null,reason='generation_timeout',finished_at=case when attempts>=2 then now() else null end where state='generating' and dispatched_at<now()-interval '5 minutes';
 if exists(select 1 from public.ootd_draft_refresh_jobs where state='generating') or exists(select 1 from public.ootd_scheduled_caption_jobs where state='generating') then return null;end if;
 select * into j from public.ootd_draft_refresh_jobs where state='queued' and attempts<2 and ootd_private.draft_refresh_budget_available(kind) order by slot,id limit 1 for update skip locked;
 if not found then return null;end if;
 update public.ootd_draft_refresh_jobs set state='generating',attempts=attempts+1,ticket=gen_random_uuid(),dispatched_at=now(),claimed_at=null where id=j.id returning * into j;
 select net.http_post(url:='https://iwpnvfoyjxhgaiegnaza.supabase.co/functions/v1/ootd-caption',headers:=jsonb_build_object('Content-Type','application/json','x-ootd-draft-refresh-ticket',j.ticket::text,'x-ootd-draft-refresh-kind',j.kind),body:='{}'::jsonb,timeout_milliseconds:=90000) into request_id;
 return request_id;
end $tick$;
