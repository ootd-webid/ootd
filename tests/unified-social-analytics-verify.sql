-- Isolated test: fixture data is rolled back, never sent to a provider.
begin;
do $$
declare d date:=(now() at time zone 'Asia/Jakarta')::date-70; due timestamptz; q uuid; q2 uuid; th uuid; p public.products%rowtype; r jsonb; fb jsonb; ig jsonb; tr jsonb;
begin
 if has_function_privilege('anon','ootd_private.social_analytics_rollup(date,date)','execute') or has_function_privilege('authenticated','ootd_private.social_analytics_rollup(date,date)','execute') then raise exception 'private rollup exposed';end if;
 select * into p from public.products where status='active' and deleted_at is null and affiliate_url<>'' limit 1;
 if not found then raise exception 'fixture missing';end if;
 due:=(d::timestamp+interval '12 hours') at time zone 'Asia/Jakarta';
 insert into public.ootd_social_queue(platform,slot,product_id,product_name,caption,affiliate_url,content_kind,media_paths) values('facebook_text',due,p.id,p.name,'Caption #afiliasi',p.affiliate_url,'text','{}') returning id into q;
 insert into public.ootd_social_queue(platform,slot,product_id,product_name,caption,affiliate_url,content_kind,media_paths) values('facebook_text',due+interval '1 hour',p.id,p.name,'Caption #afiliasi',p.affiliate_url,'text','{}') returning id into q2;
 insert into public.ootd_social_publications(queue_id,platform,slot,draft_revision,state,ticket,remote_id,published_at) select id,platform,slot,revision,'published',gen_random_uuid(),case when id=q then '101_201' else '101_202' end,slot from public.ootd_social_queue where id in (q,q2);
 insert into public.ootd_meta_engagement_samples(queue_id,remote_id,last_attempt_at,observed_at,reactions,comments,state) values(q,'101_201',now(),now(),0,null,'partial');
 -- A stale provider receipt must not be attributed to the replacement publication.
 insert into public.ootd_meta_engagement_samples(queue_id,remote_id,last_attempt_at,observed_at,reactions,comments,state) values(q2,'101_999',now(),now(),777,777,'measured');
 insert into public.ootd_threads_queue(slot,product_name,affiliate_url,caption,topic,content_kind,state,source,style,remote_id,updated_at)
 values(due,'Inspirasi fashion','','Contoh edukasi','Fashion','text','published','auto','education','101203',due) returning id into th;
 insert into public.ootd_threads_insights(queue_id,remote_id,last_attempt_at,observed_at,metrics,day_one_at,day_one)
 values(th,'101203',now(),now(),'{"views":9,"likes":0,"replies":null,"reposts":null,"quotes":null,"shares":null}',due+interval '25 hours','{"views":9,"likes":0,"replies":0,"reposts":0,"quotes":0,"shares":0}');
 r:=ootd_private.social_intelligence_snapshot(d,d+1)->'overview';
 if jsonb_array_length(r->'native')<>3 or jsonb_array_length(r->'daily')<>6 then raise exception 'invalid overview shape';end if;
 select x into fb from jsonb_array_elements(r->'native') x where x->>'channel'='facebook';
 select x into ig from jsonb_array_elements(r->'native') x where x->>'channel'='instagram';
 select x into tr from jsonb_array_elements(r->'native') x where x->>'channel'='threads';
 if (fb->>'eligible')::int<>2 or (fb->>'observed')::int<>1 then raise exception 'native receipt coverage mismatch';end if;
 if not exists(select 1 from jsonb_array_elements(fb->'metrics') x where x->>'key'='reactions' and (x->>'total')::int=0 and (x->>'covered')::int=1) then raise exception 'zero or coverage lost';end if;
 if not exists(select 1 from jsonb_array_elements(fb->'metrics') x where x->>'key'='comments' and x->'total'='null'::jsonb and (x->>'covered')::int=0) then raise exception 'missing comments fabricated';end if;
 if (ig->>'eligible')::int<>0 or exists(select 1 from jsonb_array_elements(ig->'metrics') x where x->'total'<>'null'::jsonb) then raise exception 'empty channel fabricated';end if;
 if (tr->>'comparable')::int<>1 or not exists(select 1 from jsonb_array_elements(tr->'metrics') x where x->>'key'='views' and (x->>'total')::int=9 and (x->>'covered')::int=1) then raise exception 'Threads native insights missing';end if;
 if not exists(select 1 from jsonb_array_elements(r->'daily') x where x->>'channel'='facebook' and x->>'day'=d::text and (x->>'published')::int=2) then raise exception 'WIB daily aggregation failed';end if;
 if exists(select 1 from jsonb_array_elements(r->'daily') x where x->>'day'=(d+1)::text and (x->>'published')::int<>0) then raise exception 'date isolation failed';end if;
end $$;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000002","email":"member@example.invalid","app_metadata":{"role":"admin"},"aal":"aal2","session_id":"10000000-0000-4000-8000-000000000002"}',true);
do $$begin begin perform public.ootd_social_intelligence_report((now() at time zone 'Asia/Jakarta')::date,(now() at time zone 'Asia/Jakarta')::date);raise exception 'member could read analytics';exception when insufficient_privilege then null;end;end $$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000001","email":"ootd.web.id@gmail.com","app_metadata":{"role":"admin"},"aal":"aal2","session_id":"10000000-0000-4000-8000-000000000001"}',true);
do $$declare d date:=(now() at time zone 'Asia/Jakarta')::date;r jsonb;begin
 r:=public.ootd_social_intelligence_report(d-89,d);
 if jsonb_array_length(r->'overview'->'daily')<>270 then raise exception '90-day limit failed';end if;
 begin perform public.ootd_social_intelligence_report(d-90,d);raise exception 'wide range accepted';exception when invalid_parameter_value then null;end;
end $$;
reset role;
rollback;
