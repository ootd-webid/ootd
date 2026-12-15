do $test$
declare t uuid:=gen_random_uuid();u uuid:=gen_random_uuid();q uuid;v uuid;
begin
 if has_function_privilege('anon','public.ootd_threads_generation_finish(uuid,text,text,text,text)','execute') or has_function_privilege('authenticated','public.ootd_threads_generation_finish(uuid,text,text,text,text)','execute') then raise exception 'generation finish exposed';end if;
 update public.ootd_threads_strategy set enabled=true where id;
 insert into public.ootd_threads_queue(slot,product_name,affiliate_url,caption,topic,content_kind,state,source,style,ticket,dispatched_at,generation_started_at,generation_attempts)
 values(now()+interval '10 days','Inspirasi fashion','','Menyiapkan caption','OOTD Indonesia','text','generating','auto','education',t,now(),now(),1) returning id into q;
 if public.ootd_threads_generation_finish(t,'https://example.com','Fashion','template',null) then raise exception 'local editorial link accepted';end if;
 if not public.ootd_threads_generation_finish(t,'Coba warna netral dengan bawahan polos untuk inspirasi outfit hari ini.','Fashion','template',null) then raise exception 'local fallback not accepted';end if;
 if not exists(select 1 from public.ootd_threads_queue where id=q and state='queued' and provider='template' and ticket is null and remote_id is null and publish_attempts=0) then raise exception 'wrong local receipt';end if;
 if public.ootd_threads_generation_finish(t,'Other caption','Fashion','template',null) then raise exception 'ticket replay accepted';end if;
 insert into public.ootd_threads_queue(slot,product_name,affiliate_url,caption,topic,content_kind,state,source,style,ticket,dispatched_at,generation_started_at,generation_attempts,publish_attempts)
 values(now()+interval '10 days 1 hour','Inspirasi fashion','','Menyiapkan caption','OOTD Indonesia','text','generating','auto','education',u,now(),now(),2,1) returning id into v;
 if public.ootd_threads_generation_finish(u,'Tampil dengan warna yang berbeda hari ini.','Fashion','template',null) then raise exception 'local fallback accepted after publication attempt';end if;
 if not exists(select 1 from public.ootd_threads_queue where id=v and state='generating' and provider is null) then raise exception 'unexpected mutation';end if;
end $test$;
