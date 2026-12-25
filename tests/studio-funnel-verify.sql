begin;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000001","email":"ootd.web.id@gmail.com","app_metadata":{"role":"admin"},"aal":"aal2","session_id":"10000000-0000-4000-8000-000000000001"}',true);
do $test$
declare planned jsonb; again jsonb; d timestamptz:=now()+interval '10 days';
begin
 planned:=ootd_private.plan_content('threads',d,true);
 perform set_config('test.funnel.plan',planned::text,true);
 perform set_config('test.funnel.slot',d::text,true);
 if has_table_privilege('authenticated','public.ootd_funnel_targets','update') or has_table_privilege('anon','public.ootd_funnel_targets','select') or has_function_privilege('anon','public.ootd_funnel_report(date,date)','execute') then raise exception 'Funnel target storage exposed';end if;
end $test$;
set local role authenticated;
do $test$
declare report jsonb; changed jsonb; today date:=(now() at time zone 'Asia/Jakarta')::date;
begin
 report:=public.ootd_funnel_report(today,today);
 if jsonb_array_length(report->'targets')<>4 then raise exception 'Default targets missing';end if;
 begin perform public.ootd_funnel_target_save('threads',50,0,50,1);raise exception 'Zero MOFU accepted';exception when invalid_parameter_value then null;end;
 begin perform public.ootd_funnel_target_save('journal',50,40,10,1);raise exception 'Journal BOFU accepted';exception when invalid_parameter_value then null;end;
 begin perform public.ootd_funnel_report(today-90,today);raise exception 'Oversize report accepted';exception when invalid_parameter_value then null;end;
 changed:=public.ootd_funnel_target_save('threads',0,100,0,1);
 if changed->>'revision'<>'2' then raise exception 'Target not updated';end if;
 begin perform public.ootd_funnel_target_save('threads',50,30,20,1);raise exception 'Stale revision accepted';exception when serialization_failure then null;end;
end $test$;
reset role;
do $test$
declare original jsonb:=current_setting('test.funnel.plan')::jsonb; d timestamptz:=current_setting('test.funnel.slot')::timestamptz;
begin
 if ootd_private.plan_content('threads',d,true)<>original then raise exception 'Existing plan changed';end if;
 if ootd_private.plan_content('threads',d+interval '1 minute',true)->>'stage'<>'mofu' then raise exception 'New plan ignores target';end if;
end $test$;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000002","email":"member@example.invalid","app_metadata":{"role":"admin"},"aal":"aal2","session_id":"10000000-0000-4000-8000-000000000002"}',true);
do $test$
begin
 begin perform public.ootd_funnel_target_save('threads',50,30,20,2);raise exception 'Non-owner changed target';exception when insufficient_privilege then null;end;
 begin perform public.ootd_funnel_report(current_date,current_date);raise exception 'Non-owner report exposed';exception when insufficient_privilege then null;end;
end $test$;
reset role;
rollback;
