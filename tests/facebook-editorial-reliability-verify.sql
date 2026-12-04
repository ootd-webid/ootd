begin;
do $$
declare t uuid:=gen_random_uuid();s timestamptz:=date_trunc('minute',now())+interval '60 hours';v text:='Potongan yang nyaman dan warna yang serasi dapat membantu menciptakan tampilan sehari-hari yang sederhana.';qid uuid;
begin
 if position('72 hours' in pg_get_functiondef('public.ootd_facebook_editorial_tick()'::regprocedure))=0 then raise exception 'editorial horizon not expanded';end if;
 update public.ootd_facebook_editorial_settings set enabled=true,times=array[to_char(s at time zone 'Asia/Jakarta','HH24:MI')],enabled_since=now() where id;
 update public.ootd_social_settings set enabled=true,calendar=jsonb_build_object('weekly',jsonb_build_object('1','[]'::jsonb,'2','[]'::jsonb,'3','[]'::jsonb,'4','[]'::jsonb,'5','[]'::jsonb,'6','[]'::jsonb,'7','[]'::jsonb),'dates','{}'::jsonb,'cooldown',1) where id;
 insert into public.ootd_facebook_editorial_jobs(slot,style,ticket,dispatched_at,attempts) values(s,'inspiration',t,now(),1);
 if public.ootd_facebook_editorial_claim(t) is null then raise exception 'claim failed';end if;
 if public.ootd_facebook_editorial_finish(t,v||' #promo','template',null) then raise exception 'unsafe template accepted';end if;
 if not public.ootd_facebook_editorial_finish(t,v,'template',null) then raise exception 'template fallback not accepted';end if;
 select queue_id into qid from public.ootd_facebook_editorial_jobs where slot=s and provider='template' and state='ready';
 if qid is null or not exists(select 1 from public.ootd_social_queue where id=qid and editorial and caption=v and affiliate_url='' and cardinality(media_paths)=0) then raise exception 'fallback provenance or payload wrong';end if;
 if public.ootd_facebook_editorial_finish(t,v,'template',null) then raise exception 'ticket replay accepted';end if;
end $$;
rollback;
