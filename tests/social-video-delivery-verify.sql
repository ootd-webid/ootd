-- Isolated fixtures; never run against production.
begin;
do $test$
declare p public.products%rowtype; q uuid; story uuid:=gen_random_uuid(); due timestamptz:=now()+interval '20 minutes';
 t uuid:=gen_random_uuid(); t2 uuid:=gen_random_uuid(); st uuid:=gen_random_uuid(); v timestamptz:=now(); src uuid:=gen_random_uuid();
 j uuid:=gen_random_uuid(); source_path text; rendered text; claimed jsonb; lease uuid; asset text; rev bigint;
begin
 select * into p from public.products where status='active' and deleted_at is null limit 1;
 if not found then raise exception 'Missing fixture product';end if;
 update public.ootd_threads_connection set state='valid',enabled=true,expires_at=now()+interval '1 day' where id returning revision into rev;
 insert into public.ootd_threads_queue(slot,product_id,product_name,affiliate_url,caption,topic,content_kind,media_paths,state,source,ticket,dispatched_at)
 values(due,p.id,p.name,p.affiliate_url,'Fixture #afiliasi','Fashion','reels',array['fixture.mp4'],'queued','manual',t,now()) returning id into q;
 claimed:=public.ootd_threads_claim(t);
 if claimed->>'prewarm' is distinct from 'true' or claimed->>'publish_attempts' is distinct from '0' then raise exception 'Prewarm consumed publish attempt';end if;
 if public.ootd_threads_begin(t,rev) then raise exception 'Early public send permitted';end if;
 if public.ootd_threads_finish_prewarm(t,true,null) then raise exception 'Missing checkpoint accepted';end if;
 if not public.ootd_threads_save_video_container(t,'42',repeat('a',64)) then raise exception 'Early checkpoint refused';end if;
 if not public.ootd_threads_finish_prewarm(t,true,null) or public.ootd_threads_finish_prewarm(t,true,null) then raise exception 'Prewarm receipt not single-use';end if;
 update public.ootd_threads_queue set ticket=t2,dispatched_at=now() where id=q;
 if public.ootd_threads_claim(t2) is not null then raise exception 'Prepared video reclaimed early';end if;
 update public.ootd_threads_queue set slot=now()-interval '2 seconds',publish_retry_at=now()-interval '1 second' where id=q;
 claimed:=public.ootd_threads_claim(t2);
 if claimed->>'prewarm' is distinct from 'false' or claimed->>'video_container_id' is distinct from '42' or claimed->>'publish_attempts' is distinct from '1' then raise exception 'Scheduled claim lost prepared checkpoint';end if;
 if not public.ootd_threads_begin(t2,rev) or public.ootd_threads_begin(t2,rev) then raise exception 'Publication gate not single-use';end if;
 if public.ootd_threads_finish_prewarm(t2,false,'threads_container_processing') then raise exception 'Public send was replayed';end if;

 source_path:=p.id::text||'/'||gen_random_uuid()::text||'.mp4';
 rendered:=j::text||'/'||gen_random_uuid()::text||'.mp4';
 update public.products set video_paths=array[source_path] where id=p.id;
 insert into storage.objects(id,bucket_id,name,metadata,updated_at) values(src,'product-videos',source_path,jsonb_build_object('size',2048),v);
 insert into storage.objects(id,bucket_id,name,metadata) values(gen_random_uuid(),'ootd-social-media',rendered,jsonb_build_object('size',1024));
 insert into public.ootd_social_media_jobs(id,source_bucket,source_path,source_object,source_version,purpose,state,output_path,bytes)
 values(j,'product-videos',source_path,src,v,'reels','ready',rendered,1024);
 update public.ootd_story_control set enabled=true,enabled_since=now()-interval '1 hour' where id;
 insert into public.ootd_social_queue(id,platform,slot,product_id,product_name,caption,affiliate_url,content_kind,media_paths,editorial,comment_hashtags)
 values(story,'instagram_reels',due,p.id,p.name,'Fixture #afiliasi',p.affiliate_url,'reels',array[source_path],false,array['#OOTD']);
 perform public.ootd_story_tick();
 if not exists(select 1 from public.ootd_story_jobs where queue_id=story and media_kind='video' and source_video_path=rendered) then raise exception 'Reel story not planned';end if;
 claimed:=public.ootd_story_render_claim();
 if claimed->>'id' is distinct from story::text or claimed->>'kind' is distinct from 'video' then raise exception 'Video story render claim missing';end if;
 lease:=(claimed->>'lease')::uuid;asset:=story::text||'/'||lease::text||'.mp4';
 insert into storage.objects(id,bucket_id,name,metadata) values(gen_random_uuid(),'ootd-story-media',asset,jsonb_build_object('size',1024));
 if not public.ootd_story_render_finish(story,lease) then raise exception 'Video story asset receipt refused';end if;
 update public.ootd_story_jobs set ticket=st,dispatched_at=now() where queue_id=story;
 if public.ootd_story_publish_claim(st) is not null then raise exception 'Story before Reel';end if;
 insert into public.ootd_social_publications(queue_id,platform,slot,draft_revision,state,ticket,remote_id,published_at)
 select id,platform,slot,revision,'published',gen_random_uuid(),'123',now() from public.ootd_social_queue where id=story;
 claimed:=public.ootd_story_publish_claim(st);
 if claimed->>'kind' is distinct from 'video' or claimed->>'asset_path' is distinct from asset then raise exception 'Video story publication claim failed';end if;
 if not public.ootd_story_save_container(st,'456') or public.ootd_story_save_container(st,'789') then raise exception 'Story checkpoint not exclusive';end if;
 if not public.ootd_story_publish_begin(st) or public.ootd_story_publish_begin(st) then raise exception 'Story send gate failed';end if;
 if not public.ootd_story_publish_finish(st,'published','789',null) or public.ootd_story_publish_claim(st) is not null then raise exception 'Story replayed';end if;
 if not exists(select 1 from public.ootd_social_publications where queue_id=story and state='published' and remote_id='123') then raise exception 'Source Reel receipt modified';end if;
 if has_function_privilege('authenticated','public.ootd_threads_finish_prewarm(uuid,boolean,text)','execute') or has_function_privilege('anon','public.ootd_story_save_container(uuid,text)','execute') then raise exception 'Worker functions exposed';end if;
end $test$;
rollback;
