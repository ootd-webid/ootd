begin;
do $test$
declare t uuid:=gen_random_uuid(); rev bigint; cfg bigint; at timestamptz:=now()-interval '1 minute'; payload jsonb;
begin
 if exists(select 1 from public.ootd_message_control where mode<>'review') then raise exception 'unexpected live send default';end if;
 if has_table_privilege('anon','public.ootd_message_inbox','select') or has_function_privilege('authenticated','public.ootd_message_ingest(jsonb)','execute') or has_function_privilege('anon','public.ootd_message_begin(uuid)','execute') then raise exception 'inbox exposed';end if;
 if public.ootd_message_save('facebook','auto',0) then raise exception 'unverified auto';end if;
 payload:=jsonb_build_array(jsonb_build_object('provider','facebook','mid','fixture1','sender','123','created',at,'kind','text','body','halo'));
 if public.ootd_message_ingest(payload)<>1 or public.ootd_message_ingest(payload)<>0 then raise exception 'dedupe failed';end if;
 if not exists(select 1 from public.ootd_message_inbox where mid='fixture1' and state='review') then raise exception 'review queued send';end if;
 update public.ootd_message_control set verified_at=now() where provider='facebook';
 if not public.ootd_message_save('facebook','auto',0) then raise exception 'activation failed';end if;
 update public.ootd_message_control set activated_at=now()-interval '10 minutes' where provider='facebook' returning revision into cfg;
 update public.ootd_social_connection set state='valid',expires_at=null,data_expires_at=now()+interval '1 day' where id returning revision into rev;
 payload:=jsonb_build_array(jsonb_build_object('provider','facebook','mid','fixture2','sender','456','created',at,'kind','text','body','halo'));
 perform public.ootd_message_ingest(payload);
 update public.ootd_message_inbox set state='preparing',ticket=t,connection_revision=rev,control_revision=cfg where mid='fixture2';
 if not public.ootd_message_begin(t) then raise exception 'send gate failed';end if;
 if public.ootd_message_begin(t) then raise exception 'double send';end if;
 if not public.ootd_message_finish(t,'uncertain','send_uncertain') then raise exception 'receipt failed';end if;
 if public.ootd_message_ingest(payload)<>0 then raise exception 'ambiguous replay';end if;
 payload:=jsonb_build_array(jsonb_build_object('provider','facebook','mid','fixture3','sender','789','created',at,'kind','text','body','halo'),jsonb_build_object('provider','facebook','mid','echo1','sender','789','created',now(),'kind','echo'));
 perform public.ootd_message_ingest(payload);
 if not exists(select 1 from public.ootd_message_inbox where mid='fixture3' and state='review') then raise exception 'manual echo did not stop send';end if;
end $test$;
rollback;
