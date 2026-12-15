-- Run after migration in a rollback transaction. Use a synthetic queue only.
begin;
create temporary table pulse_queue (like public.ootd_social_publications including defaults);
do $test$
declare source text; t uuid; sample record; observed text;
begin
 if has_function_privilege('anon','public.ootd_studio_system_pulse()','execute')
 or has_function_privilege('authenticated','ootd_private.refresh_system_pulse()','execute')
 then raise exception 'pulse privileges'; end if;
 begin
  perform public.ootd_studio_system_pulse();
  raise exception 'owner gate absent';
 exception when insufficient_privilege then null; end;
 select pg_get_functiondef('public.ootd_social_publish_finish(uuid,text,text,text)'::regprocedure) into source;
 if position('public.ootd_social_publications' in source)=0 then raise exception 'fixture mismatch';end if;
 execute replace(replace(source,'public.ootd_social_publish_finish','pg_temp.pulse_finish'),'public.ootd_social_publications','pg_temp.pulse_queue');
 for sample in select * from (values
  ('preparing',1,1,'failed','instagram_processing','retry'),
  ('preparing',1,1,'failed','instagram_media_rejected','failed'),
  ('preparing',3,2,'retry','social_rendition_pending','failed'),
  ('preparing',2,14,'retry','editorial_media_pending','failed'),
  ('preparing',2,2,'retry','worker_error','retry'),
  ('sending',1,2,'uncertain','meta_network_error','uncertain'),
  ('uncertain',1,2,'retry','instagram_processing','uncertain'),
  ('published',1,2,'retry','instagram_processing','published')
 ) as cases(initial,tries,age,outcome,reason,expected) loop
  insert into pg_temp.pulse_queue(queue_id,platform,slot,draft_revision,state,attempts)
   values(gen_random_uuid(),'instagram_reels',now()-make_interval(mins=>sample.age),1,sample.initial,sample.tries)
   returning ticket into t;
  perform pg_temp.pulse_finish(t,sample.outcome,null,sample.reason);
  select state into strict observed from pg_temp.pulse_queue where ticket=t;
  if observed is distinct from sample.expected then raise exception 'Unexpected result % for %',observed,sample;end if;
 end loop;
end $test$;
rollback;
