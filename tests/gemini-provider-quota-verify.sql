-- Isolated fixture only: old limits must never reject a request, including legacy callers.
do $$ declare n integer; account uuid:='00000000-0000-4000-8000-000000000001'; begin
 update public.ootd_ai_global_budget set day=(now() at time zone 'America/Los_Angeles')::date,daily_count=20,minute_start=date_trunc('minute',now()),minute_count=2,blocked_until=now()+interval '1 hour' where id=true;
 for n in 1..105 loop
  if public.ootd_ai_take_global() is distinct from true or public.ootd_caption_take_quota(account) is distinct from true then raise exception 'Internal quota still enforced at request %',n;end if;
 end loop;
 if (select daily_count from public.ootd_ai_global_budget where id=true)<>125 then raise exception 'Telemetry lost';end if;
 if not public.ootd_visual_claim(repeat('c',64),gen_random_uuid()) then raise exception 'Initial claim denied';end if;
 if public.ootd_visual_claim(repeat('c',64),gen_random_uuid()) then raise exception 'Duplicate active analysis allowed';end if;
 update public.ootd_visual_cache set state='failed',retry_after=now()+interval '10 minutes' where fingerprint=repeat('c',64);
 if not public.ootd_visual_claim(repeat('c',64),gen_random_uuid()) then raise exception 'Failed analysis cooldown still enforced';end if;
 update public.ootd_visual_cache set state='ready' where fingerprint=repeat('c',64);
 if public.ootd_visual_claim(repeat('c',64),gen_random_uuid()) then raise exception 'Cached analysis should be reused';end if;
 if has_function_privilege('anon','public.ootd_ai_take_global()','EXECUTE') or has_function_privilege('authenticated','public.ootd_caption_take_quota(uuid)','EXECUTE') then raise exception 'Telemetry exposed';end if;
end $$;
select 'PASS no internal Gemini quota, telemetry, immediate retry and cache' as result;
