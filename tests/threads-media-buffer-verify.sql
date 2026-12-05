-- Isolated regression: the media worker must see Threads without depending on a Meta draft.
begin;
do $test$
declare p public.products%rowtype; photo text; src uuid:=gen_random_uuid(); slot_future timestamptz:=date_trunc('minute',now())+interval '60 hours'; slot_failed timestamptz:=date_trunc('minute',now())-interval '2 hours'; q uuid; pending uuid; published uuid; claimed jsonb; output text;
begin
 select * into p from public.products where status='active' and deleted_at is null and affiliate_url<>'' limit 1;
 if not found then raise exception 'product fixture missing';end if;
 photo:=p.id::text||'/'||gen_random_uuid()::text||'.jpg';
 insert into public.product_images(id,product_id,url,alt,position) values(gen_random_uuid(),p.id,photo,'Fixture original',0);
 insert into storage.objects(id,bucket_id,name,metadata,updated_at) values(src,'fashion-images',photo,jsonb_build_object('size',2048),now());
 while exists(select 1 from public.ootd_threads_queue where slot=slot_future) loop slot_future:=slot_future+interval '1 minute';end loop;
 while exists(select 1 from public.ootd_threads_queue where slot=slot_failed) loop slot_failed:=slot_failed-interval '1 minute';end loop;
 insert into public.ootd_threads_queue(slot,product_id,product_name,affiliate_url,caption,topic,content_kind,media_paths,state,source,style) values(slot_future,p.id,p.name,p.affiliate_url,'Fixture #afiliasi','Fashion','photo',array[photo],'queued','auto','soft') returning id into q;
 if not exists(select 1 from ootd_private.social_media_refs(false) where path=photo and purpose='feed') then raise exception 'Threads future media missing';end if;
 insert into public.ootd_threads_queue(slot,product_id,product_name,affiliate_url,caption,topic,content_kind,media_paths,state,source,style,error_code) values(slot_failed,p.id,p.name,p.affiliate_url,'Fixture #afiliasi','Fashion','photo',array[photo],'failed','auto','soft','social_rendition_pending') returning id into pending;
 update public.ootd_threads_queue set state='cancelled' where id=q;
 if not exists(select 1 from ootd_private.social_media_refs(false) where path=photo and purpose='feed') then raise exception 'known failed media not prepared';end if;
 update public.ootd_threads_queue set state='uncertain',error_code='send_outcome_unknown' where id=pending;
 if exists(select 1 from ootd_private.social_media_refs(false) where path=photo) then raise exception 'uncertain send requeued';end if;
 if not exists(select 1 from ootd_private.social_media_refs(true) where path=photo) then raise exception 'uncertain media not retained';end if;
 update public.ootd_threads_queue set state='published',remote_id='123',updated_at=now() where id=pending;
 if exists(select 1 from ootd_private.social_media_refs(false) where path=photo) then raise exception 'published send requeued';end if;
 if not exists(select 1 from ootd_private.social_media_refs(true) where path=photo) then raise exception 'published media not retained';end if;
 if position('72 hours' in pg_get_functiondef('public.ootd_threads_plan_tick()'::regprocedure))=0 then raise exception 'Threads planning window not extended';end if;
 if has_function_privilege('anon','ootd_private.social_media_refs(boolean)','EXECUTE') or has_function_privilege('authenticated','public.ootd_threads_tick()','EXECUTE') then raise exception 'private worker exposed';end if;
end $test$;
rollback;
