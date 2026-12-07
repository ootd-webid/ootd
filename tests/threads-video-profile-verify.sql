begin;
do $test$
declare p public.products%rowtype; path text; src uuid:=gen_random_uuid(); due timestamptz:=date_trunc('minute',now())+interval '10 minutes'; old_job uuid:=gen_random_uuid(); new_job uuid:=gen_random_uuid(); lease uuid:=gen_random_uuid(); old_output text; new_output text; v timestamptz:=now();
begin
 select * into p from public.products where status='active' and deleted_at is null and affiliate_url<>'' limit 1;
 if not found then raise exception 'fixture product missing';end if;
 path:=p.id::text||'/'||gen_random_uuid()::text||'.mp4';
 update public.products set video_paths=array[path] where id=p.id;
 insert into storage.objects(id,bucket_id,name,metadata,updated_at) values(src,'product-videos',path,jsonb_build_object('size',2048),v);
 old_output:=old_job::text||'/'||gen_random_uuid()::text||'.mp4';
 new_output:=new_job::text||'/'||lease::text||'.mp4';
 insert into storage.objects(id,bucket_id,name,metadata) values(gen_random_uuid(),'ootd-social-media',old_output,jsonb_build_object('size',1024)),(gen_random_uuid(),'ootd-social-media',new_output,jsonb_build_object('size',1024));
 insert into public.ootd_social_media_jobs(id,source_bucket,source_path,source_object,source_version,purpose,state,output_path,bytes) values(old_job,'product-videos',path,src,v,'reels','ready',old_output,1024);
 insert into public.ootd_social_media_jobs(id,source_bucket,source_path,source_object,source_version,purpose,state,lease,lease_until) values(new_job,'product-videos',path,src,v,'threads_video','working',lease,now()+interval '10 minutes');
 if not public.ootd_social_media_finish(new_job,lease,null,1024) then raise exception 'Threads mp4 receipt rejected';end if;
 if public.ootd_social_media_resolve('product-videos',path,'reels') is distinct from old_output or public.ootd_social_media_resolve('product-videos',path,'threads_video') is distinct from new_output then raise exception 'profile collision';end if;
 insert into public.ootd_threads_queue(slot,product_id,product_name,affiliate_url,caption,topic,content_kind,media_paths,source) values(due,p.id,p.name,p.affiliate_url,'Caption','OOTD','reels',array[path],'manual');
 if not exists(select 1 from ootd_private.social_media_refs(false) r where r.path=path and r.purpose='threads_video') then raise exception 'Threads profile not requested';end if;
 if has_function_privilege('authenticated','public.ootd_social_media_finish(uuid,uuid,text,bigint)','EXECUTE') then raise exception 'worker RPC exposed';end if;
end $test$;
rollback;
