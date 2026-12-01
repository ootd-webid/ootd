-- Isolated fixture only. Never runs against production.
do $$ declare local_now timestamp:=date_trunc('minute',now() at time zone 'Asia/Jakarta'); plan timestamp; day_key text; chosen uuid:='20000000-0000-4000-8000-000000000001'; n int; skipped uuid;begin
 plan:=local_now+interval '2 hours';day_key:=to_char(plan,'YYYY-MM-DD');
 -- Ensure old future test fixture rows do not reserve media or cooldown.
 delete from public.ootd_social_queue;
 update public.ootd_social_settings set enabled=true,calendar=jsonb_build_object('cooldown',14,'weekly','{"1":[],"2":[],"3":[],"4":[],"5":[],"6":[],"7":[]}'::jsonb,'dates',jsonb_build_object(day_key,jsonb_build_array(jsonb_build_object('time',to_char(plan,'HH24:MI'),'channel','both','kind','reels','product_id',chosen,'photo_count',0)))) where id=true;
 select count(*) into n from public.ootd_social_queue where state='draft' and slot=plan at time zone 'Asia/Jakarta';
 if n<>2 then raise exception 'Expected two cross-platform drafts immediately after save, got %',n;end if;
 perform ootd_private.social_prepare_window(local_now);
 if (select count(*) from public.ootd_social_queue)<>2 then raise exception 'Duplicate drafts';end if;
 select id into skipped from public.ootd_social_queue where platform='facebook_reels';
 update public.ootd_social_queue set state='skipped' where id=skipped;
 update public.ootd_social_settings set enabled=false where id=true;
 if (select count(*) from public.ootd_social_queue)<>1 or not exists(select 1 from public.ootd_social_queue where id=skipped and state='skipped') then raise exception 'Disabled schedule failed to preserve skipped draft';end if;
 update public.ootd_social_settings set enabled=true where id=true;
 if (select count(*) from public.ootd_social_queue)<>2 then raise exception 'Re-enable preparation failed';end if;
 if has_function_privilege('authenticated','public.ootd_social_prepare_upcoming()','execute') or has_function_privilege('anon','public.ootd_social_prepare_upcoming()','execute') then raise exception 'Preparation RPC exposed';end if;
end $$;
select 'PASS immediate scheduled drafts, timezone, idempotency and cancellation' as result;
