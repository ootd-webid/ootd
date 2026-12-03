begin;
do $$
declare t uuid:=gen_random_uuid();s timestamptz:=date_trunc('minute',now())+interval '6 hours';v text:='Padu padan sederhana bisa terasa lebih menarik dengan memilih satu warna dasar dan menambahkan tekstur berbeda.';qid uuid;
begin
 if has_function_privilege('anon','public.ootd_facebook_editorial_save(boolean,text[],bigint)','execute') then raise exception 'public write';end if;
 if public.ootd_facebook_editorial_claim(t) is not null then raise exception 'forged ticket';end if;
 if public.ootd_facebook_editorial_save(true,array['12:00','12:00'],0) then raise exception 'duplicate time';end if;
 if not public.ootd_facebook_editorial_save(true,array[to_char(s at time zone 'Asia/Jakarta','HH24:MI')],0) then raise exception 'settings';end if;
 update public.ootd_social_settings set enabled=true,calendar=jsonb_build_object('weekly',jsonb_build_object('1','[]'::jsonb,'2','[]'::jsonb,'3','[]'::jsonb,'4','[]'::jsonb,'5','[]'::jsonb,'6','[]'::jsonb,'7','[]'::jsonb),'dates','{}'::jsonb,'cooldown',1) where id;
 insert into public.ootd_facebook_editorial_jobs(slot,style,ticket,dispatched_at,attempts) values(s,'education',t,now(),1);
 if public.ootd_facebook_editorial_claim(t) is null or public.ootd_facebook_editorial_claim(t) is not null then raise exception 'claim not exclusive';end if;
 if public.ootd_facebook_editorial_finish(t,v||' https://example.com','openai',null) then raise exception 'link allowed';end if;
 if not public.ootd_facebook_editorial_finish(t,v,'openai',null) then raise exception 'draft not saved';end if;
 select queue_id into qid from public.ootd_facebook_editorial_jobs where slot=s;
 if not exists(select 1 from public.ootd_social_queue where id=qid and editorial and product_id is null and affiliate_url='' and caption=v and content_kind='text') then raise exception 'wrong editorial payload';end if;
 if not public.ootd_facebook_editorial_save(false,array['12:00'],1) then raise exception 'disable failed';end if;
 if (select state from public.ootd_facebook_editorial_jobs where slot=s)<>'cancelled' then raise exception 'disable did not cancel';end if;
end $$;
rollback;
