begin;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000001","email":"ootd.web.id@gmail.com","app_metadata":{"role":"admin"},"aal":"aal2","session_id":"10000000-0000-4000-8000-000000000001"}',true);
do $test$
declare t uuid:=gen_random_uuid(); q uuid:=gen_random_uuid(); d timestamptz:=now()+interval '1 day'; rev bigint;
begin
 insert into public.ootd_threads_queue(id,slot,product_name,affiliate_url,caption,topic,content_kind,state,source,style)
 values(t,d,'Inspirasi fashion','','Padukan warna netral dengan bawahan polos untuk tampilan sederhana.','Fashion','text','queued','auto','education');
 perform ootd_private.plan_content('threads',d,false);
 insert into public.ootd_social_queue(id,platform,slot,product_name,caption,affiliate_url,content_kind,media_paths,editorial,comment_hashtags)
 values(q,'facebook_text',d+interval '1 minute','Branding OOTD','Pilih warna netral dan detail sederhana supaya pakaian sehari-hari mudah dipadukan.','','text','{}',true,'{}') returning revision into rev;
 perform ootd_private.plan_content('facebook_editorial',d+interval '1 minute',false);
 insert into public.ootd_story_jobs(queue_id,draft_revision,slot,state,media_kind,asset_path)
 values(q,rev,d+interval '1 minute','ready','photo',q::text||'/'||gen_random_uuid()::text||'.jpg');
 if not exists(select 1 from ootd_private.studio_slot_receipts(d,d+interval '2 minutes') where id=t::text and channel='threads' and delivery='scheduled' and stage in ('tofu','mofu')) then raise exception 'Scheduled plan classification missing';end if;
 if not exists(select 1 from ootd_private.studio_slot_receipts(d,d+interval '2 minutes') where id=q::text and story='missing_asset' and delivery='scheduled') then raise exception 'Missing Story falsely ready';end if;
 if has_function_privilege('anon','public.ootd_studio_operations_day(date)','execute') or has_function_privilege('authenticated','ootd_private.studio_slot_receipts(timestamptz,timestamptz)','execute') then raise exception 'Receipt helper exposed';end if;
end $test$;
set local role authenticated;
do $test$
declare today date:=(now() at time zone 'Asia/Jakarta')::date; report jsonb;
begin
 report:=public.ootd_studio_operations_day(today+1);
 if jsonb_typeof(report->'rows')<>'array' or (report->'totals'->>'total')::integer<2 then raise exception 'Owner missing slots';end if;
 if not exists(select 1 from jsonb_array_elements(report->'rows') x where x->>'story'='missing_asset') then raise exception 'Owner missing asset warning';end if;
 if jsonb_typeof(public.ootd_studio_team_activity_report()->'rows')<>'array' then raise exception 'Owner missing team event data';end if;
 if jsonb_typeof(public.ootd_funnel_evidence_report(today-7,today)->'rows')<>'array' then raise exception 'Owner missing evidence report';end if;
 begin perform public.ootd_studio_operations_day(today+91);raise exception 'Date bound missing';exception when invalid_parameter_value then null;end;
end $test$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000002","email":"member@example.invalid","app_metadata":{"role":"admin"},"aal":"aal2","session_id":"10000000-0000-4000-8000-000000000002"}',true);
do $test$
begin
 begin perform public.ootd_studio_operations_day(current_date);raise exception 'Contributor sees owner operations';exception when insufficient_privilege then null;end;
 begin perform public.ootd_studio_team_activity_report();raise exception 'Contributor sees team report';exception when insufficient_privilege then null;end;
 begin perform public.ootd_funnel_evidence_report(current_date-7,current_date);raise exception 'Contributor sees evidence';exception when insufficient_privilege then null;end;
end $test$;
reset role;
rollback;
