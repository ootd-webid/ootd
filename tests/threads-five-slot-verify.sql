DO $$
declare d date; i integer; n integer;
begin
 for d in select generate_series(date '2026-12-08',date '2027-01-08',interval '1 day')::date loop
  if public.ootd_threads_style(d,3,5)<>'soft' then raise exception 'text affiliate slot missing';end if;
  if public.ootd_threads_style(d,1,5) not in ('conversation','education','interaction') or public.ootd_threads_style(d,4,5) not in ('conversation','education','interaction') then raise exception 'editorial slots invalid';end if;
  if public.ootd_threads_style(d,2,5) not in ('soft','direct') or public.ootd_threads_style(d,5,5) not in ('soft','direct') then raise exception 'media slots invalid';end if;
  if public.ootd_threads_style(d,1,4) not in ('conversation','education','interaction') or public.ootd_threads_style(d,4,4) not in ('soft','direct') then raise exception 'four slot regression';end if;
 end loop;
 if position('cardinality(cfg.times)=5 and planned.idx=3' in pg_get_functiondef('public.ootd_threads_plan_tick()'::regprocedure))=0 then raise exception 'text slot media bypass missing';end if;
 if has_function_privilege('anon','public.ootd_threads_plan_tick()','EXECUTE') or has_function_privilege('authenticated','public.ootd_threads_plan_tick()','EXECUTE') then raise exception 'planner exposed';end if;
end $$;
