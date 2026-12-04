-- Isolated PostgreSQL only. Every fixture counter is rolled back.
begin;
delete from public.ootd_traffic_daily;
do $test$
declare p uuid;d date:=(now() at time zone 'Asia/Jakarta')::date;r jsonb;s bigint;c bigint;
begin
 if has_function_privilege('anon','public.ootd_analytics_report(date,date,text)','execute') or has_function_privilege('authenticated','ootd_private.analytics_snapshot(date,date,text)','execute') or has_table_privilege('authenticated','public.ootd_traffic_daily','select') then raise exception 'analytics exposed';end if;
 select id into p from public.products limit 1;
 if p is null then raise exception 'missing fixture product';end if;
 insert into public.ootd_traffic_daily(day,product_id,source,views,purchase_clicks) values
 (d-3,p,'google',4,1),
 (d-1,'00000000-0000-0000-0000-000000000000','direct',10,0),
 (d-1,p,'google',6,2),
 (d,p,'facebook',2,3);
 r:=ootd_private.analytics_snapshot(d-2,d,null);
 if jsonb_array_length(r->'daily')<>3 or (r->'daily'->0->>'views')::int<>0 or (r->'totals'->>'views')::int<>18 or (r->'totals'->>'product_views')::int<>8 or (r->'totals'->>'catalog_views')::int<>10 or (r->'totals'->>'clicks')::int<>5 or (r->'previous'->>'views')::int<>4 then raise exception 'totals or zero fill mismatch';end if;
 select sum((x->>'views')::bigint),sum((x->>'clicks')::bigint) into s,c from jsonb_array_elements(r->'daily') x;
 if s<>18 or c<>5 or jsonb_array_length(r->'products')<>1 or (r->>'product_count')::int<>1 then raise exception 'daily/product totals mismatch';end if;
 select sum((x->>'views')::bigint) into s from jsonb_array_elements(r->'sources') x;
 if s<>18 then raise exception 'channel totals mismatch';end if;
 r:=ootd_private.analytics_snapshot(d-2,d,'google');
 if (r->'totals'->>'views')::int<>6 or (r->'totals'->>'clicks')::int<>2 or (r->'previous'->>'clicks')::int<>1 or jsonb_array_length(r->'sources')<>1 then raise exception 'source filter mismatch';end if;
 r:=ootd_private.analytics_snapshot(d,d,'pinterest');
 if (r->'totals'->>'views')::int<>0 or jsonb_array_length(r->'products')<>0 or jsonb_array_length(r->'daily')<>1 then raise exception 'empty report mismatch';end if;
 -- Keep historical activity when a catalog product is removed.
 update public.products set deleted_at=now() where id=p;
 r:=ootd_private.analytics_snapshot(d-2,d,null);
 if r->'products'->0->>'status'<>'deleted' or (r->'totals'->>'product_views')::int<>8 then raise exception 'history lost on deletion';end if;
end $test$;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000002","email":"member@example.invalid","app_metadata":{"role":"admin"},"aal":"aal2","session_id":"10000000-0000-4000-8000-000000000002"}',true);
do $$begin begin perform public.ootd_analytics_report(current_date,current_date,null);raise exception 'member could read report';exception when insufficient_privilege then null;end;end $$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000001","email":"ootd.web.id@gmail.com","app_metadata":{"role":"admin"},"aal":"aal2","session_id":"10000000-0000-4000-8000-000000000001"}',true);
do $$declare d date:=(now() at time zone 'Asia/Jakarta')::date;r jsonb;begin
 r:=public.ootd_analytics_report(d-2,d,null);if (r->'totals'->>'views')::int<>18 then raise exception 'owner report failed';end if;
 begin perform public.ootd_analytics_report(d-90,d,null);raise exception 'wide range allowed';exception when invalid_parameter_value then null;end;
 begin perform public.ootd_analytics_report(d,d+1,null);raise exception 'future range allowed';exception when invalid_parameter_value then null;end;
 begin perform public.ootd_analytics_report(d,d,'bad');raise exception 'unknown source allowed';exception when invalid_parameter_value then null;end;
 begin perform public.ootd_analytics_report(null,d,null);raise exception 'null range allowed';exception when invalid_parameter_value then null;end;
end $$;
reset role;
rollback;
