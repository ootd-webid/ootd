-- Isolated test; no storage API or real publication is called.
begin;
do $test$
declare p public.products%rowtype; future_source text; unused_source text; published_source text; old_source text; source_id uuid; job_id uuid; future_output text; unused_output text; published_output text; old_output text; orphan_output text; now_slot timestamptz:=date_trunc('minute',now()); future_slot timestamptz:=date_trunc('minute',now())+interval '60 hours'; old_slot timestamptz:=date_trunc('minute',now())-interval '2 hours'; recent_slot timestamptz:=date_trunc('minute',now())-interval '2 minutes'; qid uuid; cleanup jsonb;
begin
 if has_function_privilege('anon','public.ootd_social_media_cleanup_claim()','EXECUTE') or has_function_privilege('authenticated','public.ootd_social_media_cleanup_claim()','EXECUTE') then raise exception 'cleanup exposed';end if;
 if position('72 hours' in pg_get_functiondef('ootd_private.social_prepare_window(timestamp)'::regprocedure))=0 then raise exception 'rolling window not expanded';end if;
 select * into p from public.products where status='active' and deleted_at is null and affiliate_url<>'' limit 1;
 if not found then raise exception 'fixture missing';end if;
 future_source:=p.id::text||'/'||gen_random_uuid()::text||'.mp4';
 unused_source:=p.id::text||'/'||gen_random_uuid()::text||'.mp4';
 published_source:=p.id::text||'/'||gen_random_uuid()::text||'.mp4';
 old_source:=p.id::text||'/'||gen_random_uuid()::text||'.mp4';
 update public.products set video_paths=array[future_source,unused_source,published_source] where id=p.id;
 -- Use exact minute slots with no collision in the fixture.
 while exists(select 1 from public.ootd_social_queue where slot=future_slot and platform='facebook_reels') loop future_slot:=future_slot+interval '1 minute';end loop;
 while exists(select 1 from public.ootd_social_queue where slot=recent_slot and platform='facebook_reels') loop recent_slot:=recent_slot-interval '1 minute';end loop;
 while exists(select 1 from public.ootd_social_queue where slot=old_slot and platform='facebook_reels') loop old_slot:=old_slot-interval '1 minute';end loop;
 insert into public.ootd_social_queue(platform,slot,product_id,product_name,caption,affiliate_url,content_kind,media_paths)
 values('facebook_reels',future_slot,p.id,p.name,'Test #afiliasi',p.affiliate_url,'reels',array[future_source]);
 insert into public.ootd_social_queue(platform,slot,product_id,product_name,caption,affiliate_url,content_kind,media_paths)
 values('facebook_reels',recent_slot,p.id,p.name,'Test #afiliasi',p.affiliate_url,'reels',array[published_source]) returning id into qid;
 insert into public.ootd_social_publications(queue_id,platform,slot,draft_revision,state,remote_id,published_at) select id,platform,slot,revision,'published','123',now()-interval '2 minutes' from public.ootd_social_queue where id=qid;
 insert into public.ootd_social_queue(platform,slot,product_id,product_name,caption,affiliate_url,content_kind,media_paths)
 values('facebook_reels',old_slot,p.id,p.name,'Test #afiliasi',p.affiliate_url,'reels',array[old_source]) returning id into qid;
 insert into public.ootd_social_publications(queue_id,platform,slot,draft_revision,state,remote_id,published_at) select id,platform,slot,revision,'published','456',now()-interval '2 hours' from public.ootd_social_queue where id=qid;
 foreach future_output in array array[future_source,unused_source,published_source,old_source] loop
  source_id:=gen_random_uuid();job_id:=gen_random_uuid();orphan_output:=job_id::text||'/'||gen_random_uuid()::text||'.mp4';
  insert into storage.objects(id,bucket_id,name,metadata,updated_at) values(source_id,'product-videos',future_output,jsonb_build_object('size',2048),now()-interval '2 days');
  insert into storage.objects(id,bucket_id,name,metadata,updated_at) values(gen_random_uuid(),'ootd-social-media',orphan_output,jsonb_build_object('size',1024),now()-interval '2 days');
  insert into public.ootd_social_media_jobs(id,source_bucket,source_path,source_object,source_version,purpose,state,attempt,output_path,bytes,updated_at) values(job_id,'product-videos',future_output,source_id,now()-interval '2 days','reels','ready',1,orphan_output,1024,now()-interval '2 days');
 end loop;
 select output_path into future_output from public.ootd_social_media_jobs where source_path=future_source;
 select output_path into unused_output from public.ootd_social_media_jobs where source_path=unused_source;
 select output_path into published_output from public.ootd_social_media_jobs where source_path=published_source;
 select output_path into old_output from public.ootd_social_media_jobs where source_path=old_source;
 orphan_output:=gen_random_uuid()::text||'/'||gen_random_uuid()::text||'.mp4';
 insert into storage.objects(id,bucket_id,name,metadata,updated_at) values(gen_random_uuid(),'ootd-social-media',orphan_output,jsonb_build_object('size',1024),now()-interval '2 days');
 if not exists(select 1 from ootd_private.social_media_refs(false) where path=future_source) then raise exception '60h media missing';end if;
 if exists(select 1 from ootd_private.social_media_refs(false) where path=unused_source) then raise exception 'unused catalog media scheduled';end if;
 cleanup:=public.ootd_social_media_cleanup_claim();
 if cleanup ? future_output or cleanup ? published_output then raise exception 'live or grace media selected';end if;
 if not(cleanup ? unused_output and cleanup ? old_output and cleanup ? orphan_output) then raise exception 'expired cache not selected: %',cleanup;end if;
 if exists(select 1 from public.ootd_social_media_jobs where source_path in (unused_source,old_source) and (output_path is not null or state<>'queued' or attempt<>0)) then raise exception 'cache pointer not reset';end if;
 if not exists(select 1 from public.ootd_social_publications where queue_id=qid and state='published' and remote_id='456') then raise exception 'publication receipt lost';end if;
end $test$;
rollback;
