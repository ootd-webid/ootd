begin;
do $test$
declare p public.products%rowtype; q public.ootd_social_queue%rowtype; t uuid; old_id uuid; due timestamptz:=date_trunc('minute',now()); local_day text; local_time text; payload jsonb;
begin
 if has_table_privilege('anon','public.ootd_social_publications','SELECT') or has_table_privilege('authenticated','public.ootd_social_publications','SELECT') then raise exception 'publication ledger exposed';end if;
 if has_function_privilege('anon','public.ootd_social_publish_claim(uuid)','EXECUTE') or has_function_privilege('authenticated','public.ootd_social_publish_begin(uuid)','EXECUTE') then raise exception 'publication RPC exposed';end if;
 if (select enabled_since from public.ootd_social_publish_control where id) is not null then raise exception 'publisher enabled by default';end if;
 select * into p from public.products where status='active' and deleted_at is null and affiliate_url<>'' limit 1;
 if not found then raise exception 'fixture product missing';end if;
 local_day:=to_char(due at time zone 'Asia/Jakarta','YYYY-MM-DD');local_time:=to_char(due at time zone 'Asia/Jakarta','HH24:MI');
 update public.ootd_social_settings set enabled=true,calendar=jsonb_build_object('weekly',jsonb_build_object('1','[]'::jsonb,'2','[]'::jsonb,'3','[]'::jsonb,'4','[]'::jsonb,'5','[]'::jsonb,'6','[]'::jsonb,'7','[]'::jsonb),'dates',jsonb_build_object(local_day,jsonb_build_array(jsonb_build_object('time',local_time,'channel','facebook','kind','text','photo_count',0,'product_id',p.id))),'cooldown',1) where id;
 update public.ootd_social_connection set state='valid',expires_at=null,data_expires_at=null where id;
 delete from public.ootd_social_queue where platform='facebook_text' and slot=due;
 insert into public.ootd_social_queue(platform,slot,product_id,product_name,caption,affiliate_url,content_kind,media_paths)
 values('facebook_text',due,p.id,p.name,'Caption #afiliasi',p.affiliate_url,'text','{}') returning * into q;
 insert into public.ootd_social_queue(platform,slot,product_id,product_name,caption,affiliate_url,content_kind,media_paths)
 values('facebook_text',due-interval '40 days',p.id,p.name,'Caption #afiliasi',p.affiliate_url,'text','{}') returning id into old_id;
 perform public.ootd_social_publish_tick();
 if exists(select from public.ootd_social_publications) then raise exception 'disabled publisher generated work';end if;
 update public.ootd_social_publish_control set enabled_since=due-interval '1 minute' where id;
 perform public.ootd_social_publish_tick();
 select ticket into t from public.ootd_social_publications where queue_id=q.id;
 if t is null then raise exception 'due publication not dispatched';end if;
 if exists(select from public.ootd_social_publications where queue_id=old_id) then raise exception 'historical draft replayed';end if;
 if public.ootd_social_publish_claim(gen_random_uuid()) is not null then raise exception 'forged ticket accepted';end if;
 payload:=public.ootd_social_publish_claim(t);
 if payload is null or payload->>'queue_id'<>q.id::text then raise exception 'claim failed';end if;
 if public.ootd_social_publish_claim(t) is not null then raise exception 'duplicate claim accepted';end if;
 if not public.ootd_social_publish_begin(t) or public.ootd_social_publish_begin(t) then raise exception 'public send not exclusive';end if;
 if public.ootd_social_publish_finish(t,'retry',null,'network') then raise exception 'unsafe retry accepted after send';end if;
 begin update public.ootd_social_queue set state='skipped' where id=q.id;raise exception 'locked draft was changed';exception when raise_exception then if sqlerrm='locked draft was changed' then raise;end if;end;
 if not public.ootd_social_publish_finish(t,'published','1_2') then raise exception 'publish receipt not recorded';end if;
 if public.ootd_social_publish_begin(t) then raise exception 'published slot replayed';end if;
 if not public.ootd_social_publish_comment(t,'pending') or public.ootd_social_publish_comment(t,'pending') then raise exception 'duplicate comment claim';end if;
 if not public.ootd_social_publish_comment(t,'published','99') then raise exception 'comment receipt not recorded';end if;
 if not exists(select from public.ootd_social_publications where queue_id=q.id and state='published' and published_at is not null and remote_id='1_2' and comment_state='published') then raise exception 'ledger missing receipt';end if;
end $test$;
rollback;
