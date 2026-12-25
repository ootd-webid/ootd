begin;
do $test$
declare product public.products%rowtype; qid uuid; t uuid:=gen_random_uuid(); rt uuid:=gen_random_uuid(); rev bigint; v timestamptz:=now(); claim jsonb; due timestamptz:=now()-interval '1 minute';
begin
 select * into product from public.products where status='active' and deleted_at is null limit 1;
 update public.ootd_threads_connection set state='valid',enabled=true,expires_at=now()+interval '1 day' where id returning revision into rev;
 insert into public.ootd_threads_queue(slot,product_id,product_name,affiliate_url,caption,topic,content_kind,state,source,ticket,dispatched_at)
 values(due,product.id,product.name,product.affiliate_url,'Fixture #afiliasi','Fashion','text','queued','manual',t,now()) returning id into qid;
 if public.ootd_threads_claim(t) is null then raise exception 'claim failed';end if;
 if public.ootd_threads_retry_pre_send(t,'threads_http_401') then raise exception 'permanent error retried';end if;
 if not public.ootd_threads_retry_pre_send(t,'threads_http_500') then raise exception 'safe pre-send retry refused';end if;
 if public.ootd_threads_claim(t) is not null then raise exception 'old publish ticket reused';end if;
 update public.ootd_threads_queue set ticket=t,dispatched_at=now(),publish_retry_at=now()-interval '1 second',publish_attempts=2 where id=qid;
 if public.ootd_threads_claim(t) is null then raise exception 'third claim refused';end if;
 if public.ootd_threads_retry_pre_send(t,'threads_http_500') then raise exception 'retry limit bypassed';end if;
 update public.ootd_threads_queue set state='uncertain',updated_at=v where id=qid;
 if public.ootd_threads_retry_pre_send(t,'threads_http_500') then raise exception 'ambiguous send replayed';end if;
 insert into public.ootd_publication_recovery(provider,target,source_version,ticket,dispatched_at,attempts) values('threads',qid,v,rt,now(),1);
 claim:=public.ootd_publication_recovery_claim(rt);
 if claim->>'provider' is distinct from 'threads' then raise exception 'recovery claim failed';end if;
 if public.ootd_publication_recovery_claim(rt) is not null then raise exception 'recovery ticket reused';end if;
 if public.ootd_publication_recovery_finish(rt,rev+1,'provider_published',null) then raise exception 'stale credentials accepted';end if;
 if public.ootd_publication_recovery_finish(rt,rev,'provider_published','123') then raise exception 'guessed Threads ID accepted';end if;
 if not public.ootd_publication_recovery_finish(rt,rev,'container_finished',null) then raise exception 'read-only result not recorded';end if;
 if not exists(select 1 from public.ootd_threads_queue where id=qid and state='uncertain' and remote_id is null and reconcile_code='container_finished') then raise exception 'uncertain state changed';end if;
 if has_table_privilege('authenticated','public.ootd_publication_recovery','select') or has_function_privilege('anon','public.ootd_publication_recovery_claim(uuid)','execute') or has_function_privilege('authenticated','public.ootd_threads_retry_pre_send(uuid,text)','execute') then raise exception 'recovery exposed';end if;
end $test$;
rollback;
