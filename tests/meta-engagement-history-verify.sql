begin;
do $$
declare q uuid:=gen_random_uuid();t uuid:=gen_random_uuid();rev bigint;due timestamptz:=date_trunc('minute',now())-interval '25 hours';p public.products%rowtype;payload jsonb;
begin
 if has_table_privilege('authenticated','public.ootd_meta_engagement_samples','select') or has_function_privilege('anon','public.ootd_meta_engagement_history(date,date)','execute') or has_function_privilege('authenticated','public.ootd_meta_engagement_record(uuid,uuid,text,bigint,bigint,text)','execute') then raise exception 'engagement ledger exposed';end if;
 select * into p from public.products where status='active' and deleted_at is null and affiliate_url<>'' limit 1;
 if not found then raise exception 'missing fixture';end if;
 update public.ootd_social_connection set state='valid',expires_at=null,data_expires_at=null where id returning revision into rev;
 insert into public.ootd_social_queue(id,platform,slot,product_id,product_name,caption,affiliate_url,content_kind,media_paths) values(q,'facebook_text',due,p.id,p.name,'Caption #afiliasi',p.affiliate_url,'text','{}');
 insert into public.ootd_social_publications(queue_id,platform,slot,draft_revision,state,ticket,remote_id,published_at) select id,platform,slot,revision,'published',gen_random_uuid(),'123_456',due from public.ootd_social_queue where id=q;
 -- Simulate a dispatch without making external HTTP calls.
 update public.ootd_meta_engagement_control set ticket=t,dispatched_at=now(),claimed_at=null,connection_revision=rev,state='syncing' where id;
 if public.ootd_meta_engagement_claim(gen_random_uuid()) is not null then raise exception 'forged ticket accepted';end if;
 payload:=public.ootd_meta_engagement_claim(t);
 if payload is null or not exists(select 1 from jsonb_array_elements(payload->'items') x where x->>'queue_id'=q::text) or public.ootd_meta_engagement_claim(t) is not null then raise exception 'exclusive claim failed';end if;
 if public.ootd_meta_engagement_record(t,q,'999',0,2,'measured') or public.ootd_meta_engagement_record(t,q,'123_456',null,2,'measured') then raise exception 'invalid sample accepted';end if;
 if not public.ootd_meta_engagement_record(t,q,'123_456',0,2,'measured') then raise exception 'zero measurement rejected';end if;
 if public.ootd_meta_engagement_record(t,q,'123_456',9,9,'measured') then raise exception 'receipt replay accepted';end if;
 if not exists(select 1 from public.ootd_meta_engagement_samples where queue_id=q and reactions=0 and comments=2 and day_one_at is not null and day_one_reactions=0 and day_one_comments=2) then raise exception 'first-day snapshot missing';end if;
 if not public.ootd_meta_engagement_finish(t,'ready') or public.ootd_meta_engagement_finish(t,'ready') then raise exception 'finish replay';end if;
end $$;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000002","email":"member@example.invalid","app_metadata":{"role":"admin"},"aal":"aal2","session_id":"10000000-0000-4000-8000-000000000002"}',true);
do $$begin begin perform public.ootd_meta_engagement_history((now() at time zone 'Asia/Jakarta')::date-7,(now() at time zone 'Asia/Jakarta')::date);raise exception 'member accessed engagement';exception when insufficient_privilege then null;end;end $$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000001","email":"ootd.web.id@gmail.com","app_metadata":{"role":"admin"},"aal":"aal2","session_id":"10000000-0000-4000-8000-000000000001"}',true);
do $$declare r jsonb;begin r:=public.ootd_meta_engagement_history((now() at time zone 'Asia/Jakarta')::date-7,(now() at time zone 'Asia/Jakarta')::date);if jsonb_typeof(r->'coverage')<>'array' or not exists(select 1 from jsonb_array_elements(r->'rows') x where x->>'day_one_reactions'='0' and x->>'day_one_comments'='2') then raise exception 'owner history missing';end if;if jsonb_array_length(r->'groups')<>0 then raise exception 'insufficient sample group shown';end if;end $$;
reset role;
rollback;
