-- Run only against isolated fixtures; no external API requests.
begin;
do $$
begin
 if has_table_privilege('anon','public.ootd_social_oauth_states','SELECT') or has_table_privilege('authenticated','public.ootd_social_oauth_states','INSERT') or has_function_privilege('authenticated','public.ootd_social_oauth_start(text,uuid,text,text)','EXECUTE') or has_function_privilege('anon','public.ootd_social_oauth_consume(text,uuid,text,text)','EXECUTE') or has_function_privilege('authenticated','public.ootd_social_oauth_store_meta(text,jsonb,bigint)','EXECUTE') then raise exception 'OAuth foundation exposed';end if;
 if not (select relrowsecurity from pg_class where oid='public.ootd_social_oauth_states'::regclass) then raise exception 'RLS missing';end if;
end $$;
set role service_role;
do $$
declare owner_id uuid:=gen_random_uuid(); other_id uuid:=gen_random_uuid(); session_key text:=repeat('a',64); key1 text:=repeat('b',64); key2 text:=repeat('c',64); key3 text:=repeat('d',64); key4 text:=repeat('e',64); rev bigint; meta_rev bigint;
begin
 select revision into rev from public.ootd_threads_connection where id;
 if not public.ootd_social_oauth_start('threads',owner_id,session_key,key1) then raise exception 'state start failed';end if;
 if public.ootd_social_oauth_consume('meta',owner_id,session_key,key1) is not null or public.ootd_social_oauth_consume('threads',other_id,session_key,key1) is not null or public.ootd_social_oauth_consume('threads',owner_id,repeat('f',64),key1) is not null then raise exception 'cross-boundary claim';end if;
 if public.ootd_social_oauth_consume('threads',owner_id,session_key,key1) is distinct from rev then raise exception 'claim failed';end if;
 if public.ootd_social_oauth_consume('threads',owner_id,session_key,key1) is not null then raise exception 'replay accepted';end if;
 if not public.ootd_social_oauth_start('threads',owner_id,session_key,key2) then raise exception 'second state failed';end if;
 update public.ootd_social_oauth_states set expires_at=now()-interval '1 minute' where state_hash=key2;
 if public.ootd_social_oauth_consume('threads',owner_id,session_key,key2) is not null then raise exception 'expired state accepted';end if;
 if not public.ootd_social_oauth_start('threads',owner_id,session_key,key3) then raise exception 'third state failed';end if;
 if public.ootd_social_oauth_start('threads',owner_id,session_key,key4) then raise exception 'rate limit bypass';end if;
 update public.ootd_threads_connection set revision=revision+1 where id;
 if public.ootd_social_oauth_consume('threads',owner_id,session_key,key3) is not null then raise exception 'stale revision accepted';end if;
 select revision into meta_rev from public.ootd_social_connection where id;
 if not public.ootd_social_oauth_store_meta('{"token":"fixture","appSecret":"fixture"}','{"state":"valid","page_name":"Fixture","instagram_username":"fixture"}',meta_rev) then raise exception 'guarded write failed';end if;
 if public.ootd_social_oauth_store_meta('{"token":"stale"}','{"state":"valid","page_name":"Fixture","instagram_username":"fixture"}',meta_rev) then raise exception 'stale token overwrote current token';end if;
 if public.ootd_social_read_secret()->>'value' is distinct from '{"token":"fixture","appSecret":"fixture"}' then raise exception 'stored credential changed';end if;
end $$;
reset role;
rollback;
