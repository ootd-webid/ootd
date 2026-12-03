begin;
do $$
declare q uuid; t uuid:=gen_random_uuid(); p public.products%rowtype;
begin
 if (select enabled from public.ootd_threads_connection where id) then raise exception 'Threads enabled by default';end if;
 if has_table_privilege('anon','public.ootd_threads_connection','select') or has_table_privilege('authenticated','public.ootd_threads_queue','insert') or has_function_privilege('authenticated','public.ootd_threads_secret()','execute') then raise exception 'Threads exposed';end if;
 if public.ootd_threads_claim(t) is not null or public.ootd_threads_begin(t,0) then raise exception 'forged ticket accepted';end if;
 select * into p from public.products where status='active' and deleted_at is null limit 1;
 insert into public.ootd_threads_queue(slot,product_id,product_name,affiliate_url,caption,topic,content_kind,ticket,dispatched_at)
 values(now(),p.id,p.name,p.affiliate_url,'Test #afiliasi','OOTDIndonesia','text',t,now()) returning id into q;
 if public.ootd_threads_claim(t) is not null then raise exception 'disabled queue claimed';end if;
 update public.ootd_threads_connection set state='valid',expires_at=now()+interval '1 day',enabled=true where id;
 if public.ootd_threads_claim(t) is null or public.ootd_threads_claim(t) is not null then raise exception 'claim not exclusive';end if;
 if not public.ootd_threads_begin(t,0) or public.ootd_threads_begin(t,0) then raise exception 'send not exclusive';end if;
end $$;
rollback;
