begin;
do $$
declare q uuid;t uuid:=gen_random_uuid();v jsonb:='{"views":100,"likes":10,"replies":3,"reposts":1,"quotes":2,"shares":null}';report jsonb;
begin
 if has_table_privilege('anon','public.ootd_threads_insights','select') or has_function_privilege('authenticated','public.ootd_threads_insights_report()','execute') then raise exception 'insights exposed';end if;
 if public.ootd_threads_insights_claim(t) is not null then raise exception 'forged insights ticket accepted';end if;
 insert into public.ootd_threads_queue(slot,product_name,affiliate_url,caption,topic,content_kind,state,source,style,remote_id,updated_at)
 values(now()-interval '25 hours','Inspirasi fashion','','Contoh edukasi','Fashion','text','published','auto','education','12345678',now()-interval '25 hours') returning id into q;
 update public.ootd_threads_connection set state='valid',expires_at=now()+interval '1 day' where id;
 update public.ootd_threads_insights_control set ticket=t,dispatched_at=now(),claimed_at=null where id;
 if public.ootd_threads_insights_claim(t) is null or public.ootd_threads_insights_claim(t) is not null then raise exception 'claim not exclusive';end if;
 if public.ootd_threads_insights_record(t,q,'12345678','{"views":-1,"likes":0,"replies":0,"reposts":0,"quotes":0,"shares":0}',null) then raise exception 'negative metric accepted';end if;
 if not public.ootd_threads_insights_record(t,q,'12345678',v,null) then raise exception 'valid metrics not stored';end if;
 if (select day_one from public.ootd_threads_insights where queue_id=q) is distinct from v then raise exception 'age matched sample missing';end if;
 if not public.ootd_threads_insights_record(t,q,'12345678',null,'threads_http_503') then raise exception 'error not stored';end if;
 if (select metrics from public.ootd_threads_insights where queue_id=q) is distinct from v then raise exception 'last good metrics lost';end if;
 report:=public.ootd_threads_insights_report();
 if not exists(select 1 from jsonb_array_elements(report->'groups') g where g->>'dimension'='style' and g->>'label'='education' and (g->>'samples')::int>=1) then raise exception 'group missing';end if;
 if not public.ootd_threads_insights_finish(t,'ready',null) or public.ootd_threads_insights_finish(t,'ready',null) then raise exception 'finish not exclusive';end if;
end $$;
rollback;
