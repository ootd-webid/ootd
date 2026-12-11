-- Runs in the isolated fixture transaction; no actual storage/network publication.
do $test$
declare p public.products%rowtype; photo uuid; full_path text; old_path text; obj uuid:=gen_random_uuid(); jid uuid:=gen_random_uuid(); output text; qid uuid; due timestamptz:=date_trunc('minute',now())+interval '7 hours'; stamp timestamptz:=now()-interval '2 hours'; changed jsonb;initial_caption text;initial_slot timestamptz;
begin
 if has_function_privilege('anon','ootd_private.lookbook_reconcile_drafts(uuid)','EXECUTE') or has_function_privilege('authenticated','ootd_private.lookbook_ready_photo(uuid,text,uuid)','EXECUTE') then raise exception 'lookbook privileged helper exposed';end if;
 select pr.* into p from public.products pr where pr.status='active' and pr.deleted_at is null and exists(select 1 from public.product_images i where i.product_id=pr.id) limit 1;
 if not found then raise exception 'fixture product missing';end if;
 select id into photo from public.product_images where product_id=p.id order by position,id limit 1;
 full_path:=p.id::text||'/'||photo::text||'-1080.webp';old_path:=p.id::text||'/'||gen_random_uuid()::text||'-1080.webp';
 update public.product_images set url=full_path,alt='Visual AI: Lookbook · Fixture' where id=photo;
 delete from storage.objects where bucket_id='fashion-images' and name=full_path;
 insert into storage.objects(id,bucket_id,name,metadata,updated_at) values(obj,'fashion-images',full_path,jsonb_build_object('size',120000),stamp);
 if not exists(select 1 from ootd_private.social_media_refs(false) r where r.bucket='fashion-images' and r.path=full_path and r.purpose='feed') then raise exception 'lookbook not prewarmed';end if;
 if not exists(select 1 from ootd_private.social_media_refs(true) r where r.path=full_path and r.purpose='feed') then raise exception 'lookbook not retained';end if;
 while exists(select 1 from public.ootd_social_queue where slot=due and platform='facebook_feed') loop due:=due+interval '1 minute';end loop;
 insert into public.ootd_social_queue(platform,slot,product_id,product_name,caption,affiliate_url,content_kind,media_paths)
 values('facebook_feed',due,p.id,p.name,'Test caption',p.affiliate_url,'photo',array[old_path]) returning id,caption,slot into qid,initial_caption,initial_slot;
 changed:=ootd_private.lookbook_reconcile_drafts(p.id);
 if (select media_paths from public.ootd_social_queue where id=qid) is distinct from array[old_path] then raise exception 'replaced before rendition ready';end if;
 output:=jid::text||'/'||gen_random_uuid()::text||'.jpg';
 insert into public.ootd_social_media_jobs(id,source_bucket,source_path,source_object,source_version,purpose,state,attempt,updated_at) values(jid,'fashion-images',full_path,obj,stamp,'feed','queued',0,stamp);
 insert into storage.objects(id,bucket_id,name,metadata) values(gen_random_uuid(),'ootd-social-media',output,jsonb_build_object('size',100000));
 update public.ootd_social_media_jobs set state='ready',output_path=output,bytes=100000 where id=jid;
 if (select media_paths from public.ootd_social_queue where id=qid) is distinct from array[full_path] then raise exception 'ready receipt did not reconcile draft';end if;
 if not exists(select 1 from public.ootd_social_queue where id=qid and slot=initial_slot and caption=initial_caption and content_kind='photo') then raise exception 'draft identity or schedule changed';end if;
 if ootd_private.lookbook_ready_photo(p.id,'facebook',qid) is distinct from full_path then raise exception 'ready lookup failed';end if;
 update storage.objects set updated_at=stamp+interval '1 second' where id=obj;
 if ootd_private.lookbook_ready_photo(p.id,'facebook',qid) is not null then raise exception 'accepted stale rendition';end if;
end $test$;
