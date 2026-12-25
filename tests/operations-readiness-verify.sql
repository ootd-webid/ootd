begin;
do $$declare r jsonb;begin
 if has_function_privilege('anon','public.ootd_operations_readiness_report()','EXECUTE') or has_function_privilege('authenticated','ootd_private.operations_readiness_snapshot()','EXECUTE') then raise exception 'readiness exposed';end if;
 r:=ootd_private.operations_readiness_snapshot();
 if jsonb_typeof(r->'channels')<>'array' or jsonb_typeof(r->'attention')<>'array' or jsonb_typeof(r->'comments_7d')<>'array' or jsonb_typeof(r->'media_jobs')<>'array' then raise exception 'invalid report shape';end if;
 if exists(select 1 from jsonb_array_elements(r->'channels') x where (x->>'expected')::int<>(x->>'ready')::int+(x->>'pending')::int+(x->>'missing')::int) then raise exception 'readiness accounting mismatch';end if;
 if (select coalesce(sum((x->>'missing')::int+(x->>'pending')::int),0) from jsonb_array_elements(r->'channels') x)<>jsonb_array_length(r->'attention') then raise exception 'attention accounting mismatch';end if;
end $$;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000002","email":"member@example.invalid","app_metadata":{"role":"admin"},"aal":"aal2","session_id":"10000000-0000-4000-8000-000000000002"}',true);
do $$begin begin perform public.ootd_operations_readiness_report();raise exception 'member accessed operations';exception when insufficient_privilege then null;end;end $$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000001","email":"ootd.web.id@gmail.com","app_metadata":{"role":"admin"},"aal":"aal2","session_id":"10000000-0000-4000-8000-000000000001"}',true);
do $$begin if (public.ootd_operations_readiness_report()->>'horizon_hours')::int<>72 then raise exception 'owner report failed';end if;end $$;
reset role;
rollback;
