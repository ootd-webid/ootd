begin;
do $$
declare counts jsonb; t uuid:=gen_random_uuid(); q uuid;
begin
 select jsonb_object_agg(style,n) into counts from (select public.ootd_threads_style(date '2026-12-01'+d,i,3) as style,count(*) n from generate_series(0,9) d cross join generate_series(1,3) i group by 1) s;
 if counts<> '{"conversation":9,"soft":9,"education":6,"interaction":3,"direct":3}'::jsonb then raise exception 'wrong style mix %',counts;end if;
 if has_table_privilege('anon','public.ootd_threads_strategy','select') or has_function_privilege('authenticated','public.ootd_threads_generation_claim(uuid)','execute') then raise exception 'strategy exposed';end if;
 if public.ootd_threads_save_strategy(true,array['08:00','08:00'],0) then raise exception 'duplicate times accepted';end if;
 if not public.ootd_threads_save_strategy(true,array['08:00','12:00','19:00'],0) then raise exception 'save failed';end if;
 if public.ootd_threads_generation_claim(t) is not null then raise exception 'forged ticket';end if;
 insert into public.ootd_threads_queue(slot,product_name,affiliate_url,caption,topic,content_kind,state,source,style,ticket,dispatched_at,generation_attempts) values(now()+interval '1 hour','Inspirasi fashion','','Menyiapkan caption','OOTD Indonesia','text','generating','auto','education',t,now(),1) returning id into q;
 if public.ootd_threads_generation_claim(t) is null or public.ootd_threads_generation_claim(t) is not null then raise exception 'claim not exclusive';end if;
 if public.ootd_threads_generation_finish(t,'https://example.com','Fashion','openai',null) then raise exception 'noncommercial link accepted';end if;
 if not public.ootd_threads_generation_finish(t,'Padukan warna netral untuk outfit sehari-hari.','Fashion','openai',null) then raise exception 'generation not persisted';end if;
 if (select state from public.ootd_threads_queue where id=q)<>'queued' then raise exception 'queue not ready';end if;
end $$;
rollback;
