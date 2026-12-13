do $test$
declare today date:=(now() at time zone 'America/Los_Angeles')::date;
begin
 if has_function_privilege('anon','ootd_private.draft_refresh_budget_available(text)','EXECUTE') or has_function_privilege('authenticated','ootd_private.draft_refresh_budget_available(text)','EXECUTE') then raise exception 'Quota gate exposed';end if;
 update public.ootd_ai_global_budget set day=today,daily_count=40,automation_count=40,journal_count=0,studio_count=0,minute_start=date_trunc('minute',now())-interval '1 minute',minute_count=0,automation_minute_count=0,blocked_until='-infinity' where id;
 if not found then raise exception 'Missing budget fixture';end if;
 if ootd_private.draft_refresh_budget_available('commercial') or ootd_private.draft_refresh_budget_available('threads') or not ootd_private.draft_refresh_budget_available('journal') then raise exception 'Quota exhaustion or isolation incorrect';end if;
 update public.ootd_ai_global_budget set daily_count=30,automation_count=30 where id;
 if not ootd_private.draft_refresh_budget_available('commercial') or ootd_private.draft_refresh_budget_available('threads') then raise exception 'Reserve for normal automation incorrect';end if;
 update public.ootd_ai_global_budget set daily_count=28,automation_count=28 where id;
 if not ootd_private.draft_refresh_budget_available('threads') or ootd_private.draft_refresh_budget_available('invalid') then raise exception 'Threads admission incorrect';end if;
 if (select daily_count from public.ootd_ai_global_budget where id)<>28 then raise exception 'Admission consumed quota';end if;
 update public.ootd_ai_global_budget set minute_start=date_trunc('minute',now()),minute_count=3,automation_minute_count=2 where id;
 if ootd_private.draft_refresh_budget_available('commercial') then raise exception 'Minute quota bypass';end if;
 update public.ootd_ai_global_budget set day=today-1,minute_start=date_trunc('minute',now())-interval '1 minute' where id;
 if not ootd_private.draft_refresh_budget_available('commercial') then raise exception 'Reset-day admission blocked';end if;
 update public.ootd_ai_global_budget set blocked_until=now()+interval '1 hour' where id;
 if ootd_private.draft_refresh_budget_available('journal') then raise exception 'Provider block bypass';end if;
end $test$;
