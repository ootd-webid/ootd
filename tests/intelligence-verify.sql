begin;
do $test$
declare s timestamptz:=date_trunc('minute',now())+interval '36 hours';t uuid:='60000000-0000-4000-8000-000000000001';p uuid;slug text;
begin
 if has_function_privilege('anon','public.ootd_intelligence_report()','execute') or has_table_privilege('authenticated','public.ootd_traffic_daily','select') or has_function_privilege('authenticated','public.ootd_record_traffic(text,text,text)','execute') then raise exception 'analytics exposed';end if;
 if not (select prosecdef from pg_proc where oid='public.ootd_facebook_editorial_finish(uuid,text,text,text)'::regprocedure) then raise exception 'worker permissions regression';end if;
 if has_function_privilege('authenticated','public.ootd_facebook_editorial_finish(uuid,text,text,text)','execute') then raise exception 'worker public';end if;
 select id,products.slug into p,slug from public.products where status='active' and deleted_at is null limit 1;
 if not public.ootd_record_traffic('view',null,'direct') or not public.ootd_record_traffic('view',slug,'facebook') or not public.ootd_record_traffic('click',slug,'facebook') then raise exception 'valid traffic not recorded';end if;
 if public.ootd_record_traffic('click',null,'direct') or public.ootd_record_traffic('view',slug,'bad') then raise exception 'invalid traffic accepted';end if;
 if (ootd_private.intelligence_snapshot()->'traffic'->>'views')::int<>2 or (ootd_private.intelligence_snapshot()->'traffic'->>'clicks')::int<>1 then raise exception 'aggregate mismatch';end if;
 update public.ootd_traffic_budget set minute_count=300,minute_at=date_trunc('minute',now()) where id;
 if public.ootd_record_traffic('view',null,'direct') then raise exception 'global cap bypass';end if;
 update public.ootd_facebook_editorial_settings set enabled=true,times=array[to_char(s at time zone 'Asia/Jakarta','HH24:MI')],enabled_since=now() where id;
 update public.ootd_social_settings set enabled=true,calendar=jsonb_build_object('weekly',jsonb_build_object('1','[]'::jsonb,'2','[]'::jsonb,'3','[]'::jsonb,'4','[]'::jsonb,'5','[]'::jsonb,'6','[]'::jsonb,'7','[]'::jsonb),'dates','{}'::jsonb,'cooldown',1) where id;
 insert into public.ootd_facebook_editorial_jobs(slot,style,ticket,dispatched_at,claimed_at,attempts) values(s,'education',t,now(),now(),1);
end $test$;
set local role service_role;
do $$begin if not public.ootd_facebook_editorial_finish('60000000-0000-4000-8000-000000000001','Padu padan dengan warna yang selaras dan bahan yang nyaman membantu membuat busana sehari-hari terasa lebih sederhana.','template',null) then raise exception 'service worker unable to store draft';end if;end $$;
reset role;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000002","email":"member@example.invalid","app_metadata":{"role":"admin"},"aal":"aal2","session_id":"10000000-0000-4000-8000-000000000002"}',true);
do $$begin begin perform public.ootd_intelligence_report();raise exception 'non-owner report exposed';exception when insufficient_privilege then null;end;end $$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000001","email":"ootd.web.id@gmail.com","app_metadata":{"role":"admin"},"aal":"aal2","session_id":"10000000-0000-4000-8000-000000000001"}',true);
do $$begin if public.ootd_intelligence_report()->>'horizon_hours'<>'72' then raise exception 'owner report failed';end if;end $$;
reset role;
rollback;
