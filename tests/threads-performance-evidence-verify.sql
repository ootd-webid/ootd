-- Isolated rollback-only fixture; no network or publishing.
do $test$
declare base timestamptz:=now()-interval '25 hours'; q uuid; i integer; g jsonb; rid text; v numeric;
begin
 if has_function_privilege('anon','public.ootd_threads_insights_groups()','execute') or has_function_privilege('authenticated','public.ootd_threads_insights_groups()','execute') then raise exception 'insights exposed';end if;
 -- isolate observations from other fixtures
 delete from public.ootd_threads_insights;
 for i in 1..7 loop
  rid:=(9876543200+i)::text;
  insert into public.ootd_threads_queue(slot,product_name,affiliate_url,caption,topic,content_kind,state,source,style,remote_id,updated_at)
  values(base+make_interval(secs=>i),'Inspirasi fashion','','Fixture','Fashion','text','published','auto','interaction',rid,base) returning id into q;
  v:=case when i=5 then 197 when i=6 then 1000 else 10 end;
  insert into public.ootd_threads_insights(queue_id,remote_id,day_one_at,day_one)
  values(q,case when i=6 then '9999999999' else rid end,now(),jsonb_build_object('views',v,'likes',1,'replies',0,'reposts',0,'quotes',case when i=7 then null else 0 end));
 end loop;
 select x into g from jsonb_array_elements(public.ootd_threads_insights_groups()) x where x->>'dimension'='style_format' and x->>'label'='interaction:text';
 if g is null or (g->>'samples')::int<>5 or (g->>'median_views')::numeric<>10 or (g->>'max_views')::numeric<>197 or (g->>'avg_views')::numeric<>47.4 then raise exception 'Invalid robust cohort: %',g;end if;
 if not exists(select 1 from jsonb_array_elements(public.ootd_threads_insights_groups()) x where x->>'dimension'='style' and x->>'label'='interaction') then raise exception 'Legacy group missing';end if;
end $test$;
