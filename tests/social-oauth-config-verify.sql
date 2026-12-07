begin;
do $$ begin
 if has_table_privilege('authenticated','public.ootd_social_oauth_config','SELECT') or has_function_privilege('anon','public.ootd_oauth_config_read(text)','EXECUTE') or has_function_privilege('authenticated','public.ootd_oauth_config_save(text,text,text,bigint)','EXECUTE') or has_function_privilege('authenticated','public.ootd_oauth_commit(text,text,jsonb,bigint,bigint)','EXECUTE') then raise exception 'OAuth config exposed';end if;
end $$;
set role service_role;
do $$
declare owner_id uuid:=gen_random_uuid(); s text:=repeat('a',64); k text:=repeat('b',64); k2 text:=repeat('c',64); claim jsonb; old_rev bigint;
begin
 select revision into old_rev from public.ootd_social_connection where id;
 if not public.ootd_oauth_config_save('meta',repeat('a',32),'123',0) then raise exception 'config save';end if;
 if public.ootd_oauth_config_save('meta',repeat('b',32),'123',0) then raise exception 'stale config accepted';end if;
 if (public.ootd_oauth_config_read('meta')->>'app_secret') is distinct from repeat('a',32) then raise exception 'vault read';end if;
 if (select revision from public.ootd_social_connection where id)<>old_rev then raise exception 'config rotated publisher';end if;
 if not public.ootd_oauth_begin('meta',owner_id,s,k,1) then raise exception 'begin failed';end if;
 if public.ootd_oauth_claim(gen_random_uuid(),s,k) is not null then raise exception 'wrong owner accepted';end if;
 claim:=public.ootd_oauth_claim(owner_id,s,k);
 if claim->>'provider' is distinct from 'meta' or (claim->>'revision')::bigint is distinct from old_rev then raise exception 'claim failed';end if;
 if public.ootd_oauth_claim(owner_id,s,k) is not null then raise exception 'replay accepted';end if;
 if not public.ootd_oauth_begin('meta',owner_id,s,k2,1) then raise exception 'second begin failed';end if;
 if not public.ootd_oauth_config_save('meta',repeat('b',32),'456',1) then raise exception 'config rotation failed';end if;
 if public.ootd_oauth_claim(owner_id,s,k2) is not null then raise exception 'stale state accepted';end if;
 if public.ootd_oauth_commit('meta','{"token":"fixture"}','{"state":"valid","page_name":"Fixture","instagram_username":"fixture"}',old_rev,1) then raise exception 'stale final commit accepted';end if;
 if not public.ootd_oauth_commit('meta','{"token":"fixture"}','{"state":"valid","page_name":"Fixture","instagram_username":"fixture"}',old_rev,2) then raise exception 'valid final commit failed';end if;
 if public.ootd_oauth_commit('meta','{"token":"stale"}','{"state":"valid","page_name":"Fixture","instagram_username":"fixture"}',old_rev,2) then raise exception 'stale publisher revision accepted';end if;
end $$;
reset role;
rollback;
