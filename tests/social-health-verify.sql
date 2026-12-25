begin;
do $$ begin
 if has_table_privilege('anon','public.ootd_social_health','SELECT') or has_table_privilege('authenticated','public.ootd_social_health','UPDATE') or has_function_privilege('authenticated','public.ootd_social_health_start(text)','EXECUTE') or has_function_privilege('anon','public.ootd_social_health_finish(uuid,bigint,text,text,jsonb)','EXECUTE') or has_function_privilege('authenticated','ootd_private.social_health_dispatch()','EXECUTE') then raise exception 'health exposed';end if;
end $$;
set role service_role;
do $$
declare t uuid; c jsonb; rev bigint; before_state text;
begin
 select revision,state into rev,before_state from public.ootd_social_connection where id;
 t:=public.ootd_social_health_start('meta');
 if t is null or public.ootd_social_health_start('meta') is not null then raise exception 'lease';end if;
 c:=public.ootd_social_health_claim(t);
 if c->>'provider' is distinct from 'meta' or (c->>'revision')::bigint is distinct from rev then raise exception 'claim';end if;
 if public.ootd_social_health_claim(t) is not null then raise exception 'replay';end if;
 if not public.ootd_social_health_finish(t,rev,'attention','provider_unavailable',null) then raise exception 'temporary failure';end if;
 if (select state from public.ootd_social_connection where id) is distinct from before_state or (select revision from public.ootd_social_connection where id)<>rev then raise exception 'health modified credential on transient failure';end if;
 if public.ootd_social_health_finish(t,rev,'attention',null,null) then raise exception 'finish replay';end if;
 if public.ootd_social_health_status('meta')->>'state' is distinct from 'attention' then raise exception 'status missing';end if;
 t:=public.ootd_social_health_start('meta');c:=public.ootd_social_health_claim(t);
 if public.ootd_social_health_finish(t,rev+1,'invalid','token_invalid',null) then raise exception 'stale revision accepted';end if;
 if (select state from public.ootd_social_connection where id) is distinct from before_state then raise exception 'stale write';end if;
 t:=public.ootd_social_health_start('threads');
 update public.ootd_social_health set dispatched_at=now()-interval '4 minutes' where provider='threads';
 if public.ootd_social_health_claim(t) is not null then raise exception 'expired ticket';end if;
end $$;
reset role;
rollback;
