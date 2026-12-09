begin;
do $test$
declare p public.products%rowtype; tid uuid:=gen_random_uuid(); q uuid:=gen_random_uuid(); e uuid:=gen_random_uuid(); jt uuid:=gen_random_uuid(); je uuid:=gen_random_uuid(); jc uuid:=gen_random_uuid();
 t uuid:=gen_random_uuid(); t2 uuid:=gen_random_uuid(); t3 uuid:=gen_random_uuid();
 due timestamptz:=now()+interval '8 hours'; snap text; claim jsonb; old_caption text; rev bigint; v text; source_path text; rendered text; asset text; rj uuid:=gen_random_uuid(); so uuid:=gen_random_uuid(); version_stamp timestamptz:=now();
begin
 select * into p from public.products where status='active' and deleted_at is null and affiliate_url<>'' limit 1;
 if not found then raise exception 'Fixture product missing';end if;
 insert into public.ootd_threads_queue(id,slot,product_name,affiliate_url,caption,topic,content_kind,state,source,style)
 values(tid,due,'Inspirasi fashion','','Padukan warna netral dengan bawahan polos untuk tampilan sederhana.','Fashion','text','queued','auto','education');
 snap:=ootd_private.refresh_source('threads',tid)->>'snapshot';
 insert into public.ootd_draft_refresh_jobs(id,kind,target,slot,snapshot,state,attempts,ticket,dispatched_at)
 values(jt,'threads',tid,due,snap,'generating',1,t,now());
 if public.ootd_draft_refresh_claim(t,'commercial') is not null then raise exception 'Wrong job kind accepted';end if;
 claim:=public.ootd_draft_refresh_claim(t,'threads');
 if claim->>'refresh_job' is distinct from jt::text or public.ootd_draft_refresh_claim(t,'threads') is not null then raise exception 'Claim not exclusive';end if;
 if not public.ootd_draft_refresh_finish(t,jsonb_build_object('caption','Kalau isi lemari kebanyakan warna hitam, coba pilih satu aksen yang nyambung dengan warna tersebut.','topic','Warna outfit'),'openai',null) then raise exception 'Candidate not saved';end if;
 if (select caption from public.ootd_threads_queue where id=tid) not like 'Padukan warna%' then raise exception 'Candidate changed source before apply';end if;
 if public.ootd_draft_refresh_apply(jt)<>'applied' or public.ootd_draft_refresh_apply(jt)<>'not_candidate' then raise exception 'Apply not exclusive';end if;
 if not exists(select 1 from public.ootd_threads_queue where id=tid and slot=due and state='queued' and caption like 'Kalau isi lemari%' and remote_id is null) then raise exception 'Source schedule changed';end if;

 source_path:=p.id::text||'/'||gen_random_uuid()::text||'.mp4'; rendered:=rj::text||'/'||gen_random_uuid()::text||'.mp4';
 update public.products set video_paths=array[source_path] where id=p.id;
 insert into storage.objects(id,bucket_id,name,metadata,updated_at) values(so,'product-videos',source_path,jsonb_build_object('size',2048),version_stamp);
 insert into storage.objects(id,bucket_id,name,metadata) values(gen_random_uuid(),'ootd-social-media',rendered,jsonb_build_object('size',1024));
 insert into public.ootd_social_media_jobs(id,source_bucket,source_path,source_object,source_version,purpose,state,output_path,bytes) values(rj,'product-videos',source_path,so,version_stamp,'reels','ready',rendered,1024);
 update public.ootd_story_control set enabled=true,enabled_since=now()-interval '1 hour' where id;
 insert into public.ootd_social_queue(id,platform,slot,product_id,product_name,caption,affiliate_url,content_kind,media_paths)
 values(q,'instagram_reels',due+interval '1 minute',p.id,p.name,'Caption lama #afiliasi',p.affiliate_url,'reels',array[source_path]) returning revision into rev;
 asset:=q::text||'/'||gen_random_uuid()::text||'.mp4';
 insert into storage.objects(id,bucket_id,name,metadata) values(gen_random_uuid(),'ootd-story-media',asset,jsonb_build_object('size',1024));
 insert into public.ootd_story_jobs(queue_id,draft_revision,slot,state,media_kind,source_video_path,asset_path)
 values(q,rev,due+interval '1 minute','ready','video',rendered,asset);
 snap:=ootd_private.refresh_source('commercial',q)->>'snapshot';
 insert into public.ootd_draft_refresh_jobs(id,kind,target,slot,snapshot,state,attempts,ticket,dispatched_at)
 values(jc,'commercial',q,due+interval '1 minute',snap,'generating',1,t2,now());
 claim:=public.ootd_draft_refresh_claim(t2,'commercial');
 if claim is null then raise exception 'Commercial claim missing';end if;
 if not public.ootd_draft_refresh_finish(t2,jsonb_build_object('caption','Ide padu padan yang sederhana untuk aktivitas harian. #afiliasi'),'gemini',null) then raise exception 'Commercial candidate missing';end if;
 if public.ootd_draft_refresh_apply(jc)<>'applied' then raise exception 'Ready video Story not rebound';end if;
 if not exists(select 1 from public.ootd_story_jobs s join public.ootd_social_queue sq on sq.id=s.queue_id where sq.id=q and s.state='ready' and s.asset_path=asset and s.draft_revision=sq.revision and sq.revision=rev+1 and sq.media_paths=array[source_path] and sq.affiliate_url=p.affiliate_url) then raise exception 'Story asset or revision changed incorrectly';end if;

 insert into public.ootd_social_queue(id,platform,slot,product_name,caption,affiliate_url,content_kind,media_paths,editorial,comment_hashtags)
 values(e,'facebook_text',due+interval '2 minutes','Branding OOTD','Pilih warna netral dan detail sederhana supaya pakaian sehari-hari mudah dipadukan.','','text','{}',true,'{}');
 insert into public.ootd_facebook_editorial_jobs(slot,style,state,queue_id,provider) values(due+interval '2 minutes','inspiration','ready',e,'template');
 snap:=ootd_private.refresh_source('editorial',e)->>'snapshot';
 insert into public.ootd_draft_refresh_jobs(id,kind,target,slot,snapshot,state,attempts,ticket,dispatched_at)
 values(je,'editorial',e,due+interval '2 minutes',snap,'generating',1,t3,now());
 if public.ootd_draft_refresh_claim(t3,'editorial') is null then raise exception 'Editorial claim missing';end if;
 if not public.ootd_draft_refresh_finish(t3,jsonb_build_object('caption','Aku suka ide memadukan warna krem dan cokelat, lalu memilih satu detail supaya outfit nggak terasa ramai.'),'openai',null) then raise exception 'Editorial candidate missing';end if;
 if public.ootd_draft_refresh_apply(je)<>'media_review_required' or (select caption from public.ootd_social_queue where id=e) not like 'Pilih warna%' then raise exception 'Editorial media mismatch permitted';end if;
 if exists(select 1 from public.ootd_social_publications where queue_id in (q,e)) then raise exception 'Refresh created publication';end if;
 if has_table_privilege('authenticated','public.ootd_draft_refresh_jobs','select') or has_function_privilege('anon','public.ootd_draft_refresh_claim(uuid,text)','execute') or has_function_privilege('authenticated','public.ootd_draft_refresh_apply(uuid)','execute') then raise exception 'Refresh permission exposed';end if;
end $test$;
rollback;
