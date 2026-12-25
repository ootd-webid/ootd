-- Isolated CI verification only. Do not insert synthetic publications in production.
begin;
do $$
declare d date:=(now() at time zone 'Asia/Jakarta')::date;r jsonb;
begin
 if has_function_privilege('anon','public.ootd_social_intelligence_report(date,date)','EXECUTE') or has_function_privilege('authenticated','ootd_private.social_intelligence_snapshot(date,date)','EXECUTE') then raise exception 'social report exposed';end if;
 r:=ootd_private.social_intelligence_snapshot(d-29,d);
 if jsonb_array_length(r->'delivery')<>3 or jsonb_array_length(r->'referrals')<>3 or jsonb_typeof(r->'formats')<>'array' or jsonb_typeof(r->'threads_evidence')<>'array' then raise exception 'invalid report shape';end if;
 if exists(select 1 from jsonb_array_elements(r->'delivery') x where (x->>'published')::int<0 or (x->>'failed')::int<0 or (x->>'uncertain')::int<0) then raise exception 'negative counters';end if;
end $$;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000002","email":"member@example.invalid","app_metadata":{"role":"admin"},"aal":"aal2","session_id":"10000000-0000-4000-8000-000000000002"}',true);
do $$begin begin perform public.ootd_social_intelligence_report(current_date,current_date);raise exception 'member could read report';exception when insufficient_privilege then null;end;end $$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000001","email":"ootd.web.id@gmail.com","app_metadata":{"role":"admin"},"aal":"aal2","session_id":"10000000-0000-4000-8000-000000000001"}',true);
do $$declare d date:=(now() at time zone 'Asia/Jakarta')::date;r jsonb;begin
 r:=public.ootd_social_intelligence_report(d-29,d);if jsonb_array_length(r->'delivery')<>3 then raise exception 'owner report failed';end if;
 begin perform public.ootd_social_intelligence_report(d-90,d);raise exception 'wide range accepted';exception when invalid_parameter_value then null;end;
 begin perform public.ootd_social_intelligence_report(d,d+1);raise exception 'future range accepted';exception when invalid_parameter_value then null;end;
 begin perform public.ootd_social_intelligence_report(null,d);raise exception 'null range accepted';exception when invalid_parameter_value then null;end;
end $$;
reset role;
rollback;
