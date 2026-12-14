begin;
do $test$
declare i int; q uuid; asset text; eligible text; paths text[]; fixture_paths text[]:='{}'; old timestamptz:=now()-interval '3 days'; v text:='Inspirasi fashion untuk kegiatan sehari-hari dengan pilihan warna yang sederhana.';
begin
 if has_function_privilege('anon','public.ootd_story_cleanup_confirmed_paths()','EXECUTE') or has_function_privilege('authenticated','public.ootd_story_cleanup_confirmed_paths()','EXECUTE') or not has_function_privilege('service_role','public.ootd_story_cleanup_confirmed_paths()','EXECUTE') then raise exception 'Incorrect Story cleanup privileges';end if;
 for i in 1..7 loop
  q:=gen_random_uuid();asset:=q::text||'/'||gen_random_uuid()::text||'.jpg';
  insert into public.ootd_social_queue(id,platform,slot,product_name,caption,affiliate_url,content_kind,media_paths,editorial,comment_hashtags)
  values(q,'instagram_feed',old-i*interval '1 minute','Retention fixture',v,'','photo',array[q::text||'.jpg'],true,'{}');
  insert into storage.objects(id,bucket_id,name,metadata,updated_at)
  values(gen_random_uuid(),'ootd-story-media',asset,jsonb_build_object('size',1024),case when i=5 then now() else old end);
  if i<>7 then
   insert into public.ootd_story_jobs(queue_id,draft_revision,slot,state,asset_path,remote_id,published_at,updated_at,render_until)
   select id,revision,slot,case when i=2 then 'uncertain' when i=3 then 'ready' else 'published' end,asset,
   case when i in (2,3) then null else '123' end,
   case when i in (2,3) then null when i=4 then now()-interval '1 day' else old end,
   case when i=6 then now() else old end,null from public.ootd_social_queue where id=q;
  end if;
  fixture_paths:=array_append(fixture_paths,asset);
  if i=1 then eligible:=asset;end if;
 end loop;
 select array_agg(p) into paths from unnest(public.ootd_story_cleanup_confirmed_paths()) p where p=any(fixture_paths);
 if paths is distinct from array[eligible] then raise exception 'Incorrect early retention eligibility: %',paths;end if;
end $test$;
rollback;
