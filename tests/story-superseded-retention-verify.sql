begin;
do $test$
declare i int; q uuid; asset text; current_asset text; eligible text; paths text[]; fixture_paths text[]:='{}'; old timestamptz:=now()-interval '3 days'; v text:='Inspirasi fashion untuk kegiatan sehari-hari dengan pilihan warna yang sederhana.';
begin
 if has_function_privilege('anon','public.ootd_story_cleanup_superseded_paths()','EXECUTE') or has_function_privilege('authenticated','public.ootd_story_cleanup_superseded_paths()','EXECUTE') or not has_function_privilege('service_role','public.ootd_story_cleanup_superseded_paths()','EXECUTE') then raise exception 'Incorrect cleanup privileges';end if;
 for i in 1..12 loop
  q:=gen_random_uuid();asset:=q::text||'/'||gen_random_uuid()::text||'.jpg';current_asset:=q::text||'/'||gen_random_uuid()::text||'.jpg';
  insert into public.ootd_social_queue(id,platform,slot,product_name,caption,affiliate_url,content_kind,media_paths,editorial,comment_hashtags)
  values(q,'instagram_feed',old-i*interval '1 minute','Retention fixture',v,'','photo',array[q::text||'.jpg'],true,'{}');
  insert into storage.objects(id,bucket_id,name,metadata,updated_at)
  values(gen_random_uuid(),'ootd-story-media',asset,jsonb_build_object('size',1024),case when i=4 then now() else old end);
  if i<>7 then
   insert into public.ootd_social_publications(queue_id,platform,slot,draft_revision,state,remote_id,published_at,updated_at)
   select id,platform,slot,revision+case when i=8 then 1 else 0 end,'published','200'||i,case when i=11 then now() else old end,old from public.ootd_social_queue where id=q;
  end if;
  if i<>12 then
   insert into public.ootd_story_jobs(queue_id,draft_revision,slot,state,asset_path,remote_id,published_at,updated_at,render_until)
   select id,revision,slot,case when i=2 then 'uncertain' when i=3 then 'ready' else 'published' end,
    case when i=6 then asset else current_asset end,case when i in (2,3) then null else '100'||i end,
    case when i in (2,3) then null else old end,old,case when i=9 then now()+interval '1 hour' else null end from public.ootd_social_queue where id=q;
  end if;
  if i in (5,10) then
   insert into public.ootd_draft_refresh_jobs(kind,target,slot,snapshot,state,story_path)
   values('editorial',q,old-i*interval '1 minute',md5(q::text),case when i=5 then 'candidate' else 'applied' end,case when i=10 then asset else null end);
  end if;
  fixture_paths:=array_append(fixture_paths,asset);
  if i=1 then eligible:=asset;end if;
 end loop;
 select array_agg(p) into paths from unnest(public.ootd_story_cleanup_superseded_paths()) p where p=any(fixture_paths);
 if paths is distinct from array[eligible] then raise exception 'Incorrect superseded retention eligibility: %',paths;end if;
end $test$;
rollback;
