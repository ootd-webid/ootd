-- Isolated rollback-only fixture. Does not invoke scheduler or HTTP.
do $test$
declare a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); first_id uuid; second_id uuid; photo text; p uuid; due timestamptz:=((now() at time zone 'Asia/Jakarta')::date+100+time '10:00') at time zone 'Asia/Jakarta'; qid uuid;
begin
 if has_function_privilege('anon','ootd_private.threads_rotation_product(timestamptz)','execute') or has_function_privilege('authenticated','ootd_private.threads_rotation_product(timestamptz)','execute') then raise exception 'rotation helper exposed';end if;
 if has_function_privilege('anon','public.ootd_threads_plan_tick()','execute') or has_function_privilege('authenticated','public.ootd_threads_plan_tick()','execute') then raise exception 'planner exposed';end if;
 update public.products set status='soldout';
 insert into public.products(id,name,affiliate_url,status,created_at) values
 (a,'Rotation A','https://example.invalid/a','active',now()),(b,'Rotation B','https://example.invalid/b','active',now()-interval '1 day'),(c,'Rotation C no photo','https://example.invalid/c','active',now()+interval '1 day');
 foreach p in array array[a,b,c] loop
  photo:=p::text||'/'||gen_random_uuid()::text||'.webp';
  insert into public.product_images(id,product_id,url,position,alt) values(gen_random_uuid(),p,photo,0,'Visual AI: Lookbook');
  if p<>c then insert into storage.objects(id,bucket_id,name,metadata) values(gen_random_uuid(),'fashion-images',photo,jsonb_build_object('size',120000));end if;
 end loop;
 first_id:=ootd_private.threads_rotation_product(due);
 if first_id is distinct from a then raise exception 'newest eligible product not selected: %',first_id;end if;
 -- Include a future reserved slot even when the candidate slot is earlier.
 insert into public.ootd_threads_queue(slot,product_id,product_name,affiliate_url,caption,topic,content_kind,media_paths,state,source,style)
 values(due+interval '3 hours',a,'Rotation A','https://example.invalid/a','Menyiapkan caption','OOTD Indonesia','photo',array[ootd_private.threads_ai_photo(a)],'generating','auto','soft') returning id into qid;
 second_id:=ootd_private.threads_rotation_product(due);
 if second_id is distinct from b then raise exception 'same-day reservation ignored: %',second_id;end if;
 if ootd_private.threads_rotation_product(due-interval '1 day') is distinct from b then raise exception '72-hour exposure ignored';end if;
 update public.ootd_threads_queue set state='failed' where id=qid;
 if ootd_private.threads_rotation_product(due) is distinct from a then raise exception 'failed unsent row unfairly penalized';end if;
 update public.ootd_threads_queue set state='queued' where id=qid;
 update public.products set status='soldout' where id=b;
 if ootd_private.threads_rotation_product(due) is distinct from a then raise exception 'small catalog fallback failed';end if;
 update public.products set status='soldout' where id=a;
 if ootd_private.threads_rotation_product(due) is not null then raise exception 'missing image candidate selected';end if;
 if position('ootd_private.threads_rotation_product(planned.slot)' in pg_get_functiondef('public.ootd_threads_plan_tick()'::regprocedure))=0 then raise exception 'planner not integrated';end if;
end $test$;
