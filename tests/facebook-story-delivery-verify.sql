begin;
do $test$
declare p public.products%rowtype; q uuid:=gen_random_uuid(); photo uuid:=gen_random_uuid(); due timestamptz:=now()+interval '20 minutes';
 t uuid:=gen_random_uuid(); st uuid:=gen_random_uuid(); v timestamptz:=now(); src uuid:=gen_random_uuid();
 j uuid:=gen_random_uuid(); source_path text; rendered text; claimed jsonb; lease uuid; asset text;
begin
 if (select facebook_enabled from public.ootd_story_control where id) then raise exception 'Facebook Stories enabled by default';end if;
 select * into p from public.products where status='active' and deleted_at is null and affiliate_url<>'' limit 1;
 if not found then raise exception 'Missing product fixture';end if;
 source_path:=p.id::text||'/'||gen_random_uuid()::text||'.mp4';
 rendered:=j::text||'/'||gen_random_uuid()::text||'.mp4';
 update public.products set video_paths=array[source_path] where id=p.id;
 insert into storage.objects(id,bucket_id,name,metadata,updated_at) values(src,'product-videos',source_path,jsonb_build_object('size',2048),v);
 insert into storage.objects(id,bucket_id,name,metadata) values(gen_random_uuid(),'ootd-social-media',rendered,jsonb_build_object('size',1024));
 insert into public.ootd_social_media_jobs(id,source_bucket,source_path,source_object,source_version,purpose,state,output_path,bytes)
 values(j,'product-videos',source_path,src,v,'reels','ready',rendered,1024);
 update public.ootd_story_control set enabled=false,enabled_since=null,facebook_enabled=true,facebook_enabled_since=now()-interval '1 hour' where id;
 insert into public.ootd_social_queue(id,platform,slot,product_id,product_name,caption,affiliate_url,content_kind,media_paths,editorial,comment_hashtags)
 values(q,'facebook_reels',due,p.id,p.name,'Fixture #afiliasi',p.affiliate_url,'reels',array[source_path],false,array['#OOTD']);
 insert into public.ootd_social_queue(id,platform,slot,product_name,caption,affiliate_url,content_kind,media_paths,editorial,comment_hashtags)
 values(photo,'facebook_feed',due+interval '1 minute','Branding OOTD','Perpaduan warna netral dan tekstur yang sederhana membantu menyusun gaya sehari-hari yang serasi.','','photo',array[photo::text||'.jpg'],true,'{}');
 insert into public.ootd_facebook_editorial_jobs(slot,style,state,queue_id,provider) values(due+interval '1 minute','inspiration','ready',photo,'template');
 perform public.ootd_story_tick();
 if not exists(select 1 from public.ootd_story_jobs where queue_id=q and media_kind='video' and source_video_path=rendered) then raise exception 'Facebook video Story not planned independently';end if;
 if not exists(select 1 from public.ootd_story_jobs where queue_id=photo and media_kind='photo') then raise exception 'Facebook photo Story not planned';end if;
 claimed:=public.ootd_story_render_claim();
 if claimed->>'id' is distinct from q::text or claimed->>'kind' is distinct from 'video' then raise exception 'Video render claim missing';end if;
 lease:=(claimed->>'lease')::uuid;asset:=q::text||'/'||lease::text||'.mp4';
 insert into storage.objects(id,bucket_id,name,metadata) values(gen_random_uuid(),'ootd-story-media',asset,jsonb_build_object('size',1024));
 if not public.ootd_story_render_finish(q,lease) then raise exception 'Video render receipt refused';end if;
 update public.ootd_story_jobs set ticket=st,dispatched_at=now() where queue_id=q;
 if public.ootd_story_publish_claim(st) is not null then raise exception 'Story before source Reel';end if;
 insert into public.ootd_social_publications(queue_id,platform,slot,draft_revision,state,ticket,remote_id,published_at)
 select id,platform,slot,revision,'published',gen_random_uuid(),'123_456',now() from public.ootd_social_queue where id=q;
 claimed:=public.ootd_story_publish_claim(st);
 if claimed->>'platform' is distinct from 'facebook_reels' then raise exception 'Wrong Story platform';end if;
 if not public.ootd_story_save_container(st,'42') then raise exception 'Checkpoint missing';end if;
 if not public.ootd_story_publish_begin(st) or public.ootd_story_publish_begin(st) then raise exception 'Send gate not exclusive';end if;
 if public.ootd_story_publish_finish(st,'published','99_123',null) then raise exception 'Unrecorded Story accepted';end if;
 if not public.ootd_story_record_provider_receipt(st,'99_123') or public.ootd_story_record_provider_receipt(st,'99_456') then raise exception 'Receipt not immutable';end if;
 if public.ootd_story_publish_finish(st,'published','99_456',null) then raise exception 'Wrong receipt accepted';end if;
 if not public.ootd_story_publish_finish(st,'published','99_123',null) or public.ootd_story_publish_claim(st) is not null then raise exception 'Receipt refused or Story replayed';end if;
 if has_function_privilege('anon','public.ootd_story_record_provider_receipt(uuid,text)','execute') or has_function_privilege('authenticated','public.ootd_story_record_provider_receipt(uuid,text)','execute') then raise exception 'Receipt worker exposed';end if;
end $test$;
rollback;
