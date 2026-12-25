begin;
do $test$
declare p public.products%rowtype; q uuid; t uuid:=gen_random_uuid(); rev bigint; cfg bigint; created timestamptz:=now()-interval '1 minute';
begin
 if exists(select 1 from public.ootd_comment_control where mode<>'off') then raise exception 'automation enabled by migration';end if;
 if has_table_privilege('anon','public.ootd_comment_receipts','select') or has_function_privilege('authenticated','public.ootd_comment_record(uuid,bigint,bigint,text,text,timestamptz,text,text,text,boolean)','execute') then raise exception 'comment access exposed';end if;
 if public.ootd_comment_save('threads','auto',0) then raise exception 'unverified auto enabled';end if;
 update public.ootd_threads_connection set state='valid',expires_at=now()+interval '1 day' where id returning revision into rev;
 select * into p from public.products where status='active' and deleted_at is null limit 1;
 insert into public.ootd_threads_queue(slot,product_id,product_name,affiliate_url,caption,topic,content_kind,state,source,remote_id)
 values(now()-interval '5 minutes',p.id,p.name,p.affiliate_url,'Fixture','Fashion','text','published','manual','987654321') returning id into q;
 if not public.ootd_comment_save('threads','review',0) then raise exception 'review refused';end if;
 update public.ootd_comment_control set ticket=t,dispatched_at=now(),enabled_since=now()-interval '10 minutes' where provider='threads' returning revision into cfg;
 if public.ootd_comment_claim(t)->>'provider' is distinct from 'threads' then raise exception 'claim failed';end if;
 if public.ootd_comment_claim(t) is not null then raise exception 'replay accepted';end if;
 if public.ootd_comment_record(t,cfg,rev,'987654321','123',created,'positive','Bagus','Terima kasih sudah mampir, Kak!',true) is distinct from 'review' then raise exception 'review mode sent';end if;
 if public.ootd_comment_record(t,cfg,rev,'987654321','123',created,'positive','Bagus','Terima kasih sudah mampir, Kak!',true) is not null then raise exception 'duplicate accepted';end if;
 if not public.ootd_comment_check_finish(t,cfg,rev,'ready') then raise exception 'check not recorded';end if;
 if not public.ootd_comment_save('threads','auto',cfg) then raise exception 'verified auto refused';end if;
 t:=gen_random_uuid();update public.ootd_comment_control set ticket=t,dispatched_at=now(),enabled_since=now()-interval '10 minutes' where provider='threads' returning revision into cfg;
 perform public.ootd_comment_claim(t);
 if public.ootd_comment_record(t,cfg,rev,'987654321','124',created,'question','Berapa harga?','Terima kasih sudah mampir, Kak!',true) is distinct from 'review' then raise exception 'question sent';end if;
 if public.ootd_comment_record(t,cfg,rev,'987654321','125',created,'positive','Bagus','Terima kasih sudah mampir, Kak!',true) is distinct from 'sending' then raise exception 'safe reply not claimed';end if;
 if not public.ootd_comment_finish(t,'125',null) then raise exception 'ambiguous response not recorded';end if;
 if public.ootd_comment_record(t,cfg,rev,'987654321','125',created,'positive','Bagus','Terima kasih sudah mampir, Kak!',true) is not null then raise exception 'ambiguous response replayed';end if;
 if public.ootd_comment_record(t,cfg,rev,'1234','126',created,'positive','Bagus','Terima kasih sudah mampir, Kak!',true) is not null then raise exception 'unowned post accepted';end if;
end $test$;
rollback;
