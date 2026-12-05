-- Isolated transactional regression; never sends a publication.
begin;
do $test$
declare p public.products%rowtype; base timestamp:=date_trunc('day',now() at time zone 'Asia/Jakarta')+interval '4 days 9 hours'; v text[]; n integer; i integer; moment timestamp; initial_count integer; expected_count integer;
begin
 for i in 0..9 loop
  select count(*) filter(where public.ootd_threads_style(date '2026-12-06'+i,idx,4) in ('soft','direct')) into n from generate_series(1,4)idx;
  if n<>2 then raise exception 'Threads must have two product posts';end if;
 end loop;
 if has_function_privilege('anon','public.ootd_threads_plan_tick()','execute') or has_function_privilege('authenticated','public.ootd_threads_plan_tick()','execute') then raise exception 'planner exposed';end if;
 select * into p from public.products where status='active' and deleted_at is null and affiliate_url like 'https://%' limit 1;
 if not found then raise exception 'product fixture missing';end if;
 update public.products set status='soldout' where id<>p.id;
 v:=array[p.id::text||'/'||gen_random_uuid()::text||'.mp4',p.id::text||'/'||gen_random_uuid()::text||'.mp4',p.id::text||'/'||gen_random_uuid()::text||'.mp4'];
 for i in 1..3 loop
  insert into storage.objects(id,bucket_id,name,metadata,updated_at) values(gen_random_uuid(),'product-videos',v[i],jsonb_build_object('size',1024),now());
 end loop;
 update public.ootd_social_settings set enabled=true,calendar=jsonb_build_object('weekly',(select jsonb_object_agg(d::text,jsonb_build_array(jsonb_build_object('time','09:00','channel','both','kind','reels','product_id',null,'photo_count',0),jsonb_build_object('time','19:00','channel','both','kind','reels','product_id',null,'photo_count',0))) from generate_series(1,7)d),'dates','{}'::jsonb,'cooldown',14) where id;
 delete from public.ootd_social_publications;
 delete from public.ootd_social_queue;
 for n in 1..3 loop
  delete from public.ootd_social_queue;
  update public.products set video_paths=v[1:n],video_path=v[1] where id=p.id;
  for i in 0..3 loop
   moment:=base+make_interval(days=>i/2)+case when mod(i,2)=1 then interval '10 hours' else interval '0 hours' end;
   perform ootd_private.social_schedule_minute(moment);
  end loop;
  select count(*) into initial_count from public.ootd_social_queue where platform='facebook_reels';
  if initial_count<>4 then raise exception 'rotation exhausted for % videos: %',n,initial_count;end if;
  select count(distinct media_paths[1]) into expected_count from public.ootd_social_queue where platform='facebook_reels';
  if expected_count<>n then raise exception 'did not rotate % available videos: %',n,expected_count;end if;
  perform ootd_private.social_schedule_minute(base);
  if (select count(*) from public.ootd_social_queue)<>8 then raise exception 'duplicate slot generated';end if;
 end loop;
end $test$;
rollback;
