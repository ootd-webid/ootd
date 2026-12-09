begin;
do $test$
declare base timestamptz:=now()+interval '1 day'; p jsonb; previous jsonb; i integer; runs integer:=0; s record; t uuid:=gen_random_uuid(); q uuid;
begin
 -- An identical slot is idempotent even when another platform plans in between.
 p:=ootd_private.plan_content('threads',base,false);
 perform ootd_private.plan_content('instagram_editorial',base,false);
 if p<>ootd_private.plan_content('threads',base,false) then raise exception 'Plan changed on retry';end if;
 if p->>'stage' not in ('tofu','mofu') then raise exception 'Noncommercial BOFU';end if;
 for i in 1..50 loop
  p:=ootd_private.plan_content('threads',base+make_interval(hours=>i),mod(i,5) in (2,3,0));
  if (mod(i,5) in (2,3,0)) and p->>'stage'='tofu' then raise exception 'Commercial TOFU';end if;
 end loop;
 -- Reverse order and gaps cannot introduce three consecutive BOFU plans.
 for i in reverse 20..1 loop
  perform ootd_private.plan_content('facebook_reels',base+make_interval(hours=>i),true);
 end loop;
 for s in select funnel_stage from public.ootd_content_plans where surface='facebook_reels' order by slot loop
  runs:=case when s.funnel_stage='bofu' then runs+1 else 0 end;
  if runs>2 then raise exception 'BOFU run exceeded limit';end if;
 end loop;
 if (select count(distinct angle) from public.ootd_content_plans where surface='threads')<8 then raise exception 'Angles not rotated';end if;
 if has_table_privilege('anon','public.ootd_content_plans','select') or has_table_privilege('authenticated','public.ootd_content_plans','insert') or has_function_privilege('authenticated','ootd_private.plan_content(text,timestamptz,boolean)','execute') then raise exception 'Private planner exposed';end if;
 update public.ootd_threads_strategy set enabled=true where id;
 if public.ootd_threads_generation_claim(t) is not null then raise exception 'Forged generation ticket';end if;
 insert into public.ootd_threads_queue(slot,product_name,affiliate_url,caption,topic,content_kind,state,source,style,ticket,dispatched_at,generation_attempts)
 values(base+interval '53 hours','Inspirasi fashion','','Menyiapkan caption','OOTD Indonesia','text','generating','auto','education',t,now(),1) returning id into q;
 p:=public.ootd_threads_generation_claim(t);
 if p->'content_plan' is null or public.ootd_threads_generation_claim(t) is not null then raise exception 'Claim missing plan or replayed';end if;
 if not public.ootd_threads_generation_finish(t,'Padukan warna netral untuk outfit sehari-hari.','Fashion','openai',null) then raise exception 'Generation contract changed';end if;
 if (select state from public.ootd_threads_queue where id=q)<>'queued' then raise exception 'Generation not queued';end if;
end $test$;
rollback;
