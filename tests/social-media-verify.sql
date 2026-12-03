begin;
do $test$
declare p public.products%rowtype; path text; source_id uuid:=gen_random_uuid(); due timestamptz:=date_trunc('minute',now())+interval '10 minutes'; claimed jsonb; job uuid; lease uuid; output text; previous timestamptz:=now();
begin
 if has_table_privilege('anon','public.ootd_social_media_jobs','SELECT') or has_table_privilege('authenticated','public.ootd_social_media_jobs','SELECT') then raise exception 'media jobs exposed';end if;
 if has_function_privilege('anon','public.ootd_social_media_claim()','EXECUTE') or has_function_privilege('authenticated','public.ootd_social_media_finish(uuid,uuid,text,bigint)','EXECUTE') then raise exception 'worker RPC exposed';end if;
 if (select public from storage.buckets where id='ootd-social-media') is distinct from false then raise exception 'social storage not private';end if;
 select * into p from public.products where status='active' and deleted_at is null and affiliate_url<>'' limit 1;
 if not found then raise exception 'active fixture product missing';end if;
 path:=p.id::text||'/'||gen_random_uuid()::text||'.webm';
 update public.products set video_paths=array[path] where id=p.id;
 insert into storage.objects(id,bucket_id,name,metadata,updated_at) values(source_id,'product-videos',path,jsonb_build_object('size',2048),previous);
 update public.ootd_social_queue set state='skipped' where state='draft';
 delete from public.ootd_social_queue where platform='facebook_reels' and slot=due;
 insert into public.ootd_social_queue(platform,slot,product_id,product_name,caption,affiliate_url,content_kind,media_paths)
 values('facebook_reels',due,p.id,p.name,'Caption #afiliasi',p.affiliate_url,'reels',array[path]);
 claimed:=public.ootd_social_media_claim();
 if claimed is null or claimed->>'path' is distinct from path or claimed->>'purpose'<>'reels' then raise exception 'scheduled source not prioritized';end if;
 job:=(claimed->>'id')::uuid;lease:=(claimed->>'lease')::uuid;
 if public.ootd_social_media_finish(job,gen_random_uuid(),null,1024) then raise exception 'wrong lease accepted';end if;
 if public.ootd_social_media_finish(job,lease,null,1024) then raise exception 'missing output accepted';end if;
 output:=job::text||'/'||lease::text||'.mp4';
 insert into storage.objects(id,bucket_id,name,metadata) values(gen_random_uuid(),'ootd-social-media',output,jsonb_build_object('size',1024));
 if not public.ootd_social_media_finish(job,lease,null,1024) then raise exception 'output not finalized';end if;
 if public.ootd_social_media_resolve('product-videos',path,'reels') is distinct from output then raise exception 'ready rendition not resolved';end if;
 if public.ootd_social_media_finish(job,lease,null,1024) then raise exception 'lease replay accepted';end if;
 if not exists(select from storage.objects where id=source_id and name=path and updated_at=previous) then raise exception 'original source modified';end if;
 update storage.objects set updated_at=previous+interval '1 second' where id=source_id;
 if public.ootd_social_media_resolve('product-videos',path,'reels') is not null then raise exception 'stale source rendition accepted';end if;
end $test$;
rollback;
