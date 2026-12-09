begin;
do $test$
declare q uuid:=gen_random_uuid(); due timestamptz:=now()+interval '20 minutes'; st uuid:=gen_random_uuid(); claimed jsonb; lease uuid; asset text;
 caption_text text:='Perpaduan warna netral dan tekstur yang sederhana membantu menyusun gaya sehari-hari yang serasi.';
begin
 update public.ootd_story_control set enabled=false,enabled_since=null,facebook_enabled=true,facebook_enabled_since=now()-interval '1 hour' where id;
 insert into public.ootd_social_queue(id,platform,slot,product_name,caption,affiliate_url,content_kind,media_paths,editorial,comment_hashtags)
 values(q,'facebook_text',due,'Branding OOTD',caption_text,'','text','{}',true,'{}');
 insert into public.ootd_facebook_editorial_jobs(slot,style,state,queue_id,provider) values(due,'inspiration','ready',q,'template');
 perform public.ootd_story_tick();
 if not exists(select 1 from public.ootd_story_jobs where queue_id=q and media_kind='photo') then raise exception 'Text Story not planned';end if;
 claimed:=public.ootd_story_render_claim();
 if claimed->>'id' is distinct from q::text or claimed->>'kind' is distinct from 'text' or claimed->>'caption' is distinct from caption_text then raise exception 'Exact text render claim missing';end if;
 lease:=(claimed->>'lease')::uuid;asset:=q::text||'/'||lease::text||'.jpg';
 insert into storage.objects(id,bucket_id,name,metadata) values(gen_random_uuid(),'ootd-story-media',asset,jsonb_build_object('size',1024));
 if not public.ootd_story_render_finish(q,lease) then raise exception 'Text Story receipt refused';end if;
 update public.ootd_story_jobs set ticket=st,dispatched_at=now() where queue_id=q;
 if public.ootd_story_publish_claim(st) is not null then raise exception 'Story before source text';end if;
 insert into public.ootd_social_publications(queue_id,platform,slot,draft_revision,state,ticket,remote_id,published_at)
 select id,platform,slot,revision,'published',gen_random_uuid(),'123_456',now() from public.ootd_social_queue where id=q;
 claimed:=public.ootd_story_publish_claim(st);
 if claimed->>'platform' is distinct from 'facebook_text' or claimed->>'kind' is distinct from 'photo' then raise exception 'Wrong text Story publication kind';end if;
 if not public.ootd_story_save_container(st,'42') or not public.ootd_story_publish_begin(st) then raise exception 'Text Story send gate failed';end if;
 if public.ootd_story_publish_finish(st,'published','99_123',null) then raise exception 'Unrecorded text Story accepted';end if;
 if not public.ootd_story_record_provider_receipt(st,'99_123') or not public.ootd_story_publish_finish(st,'published','99_123',null) then raise exception 'Text Story receipt rejected';end if;
end $test$;
rollback;
