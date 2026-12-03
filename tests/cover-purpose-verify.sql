begin;
do $$
declare target uuid;job uuid:=gen_random_uuid();cached uuid;before_count integer;version timestamptz;src uuid;
begin
 if has_table_privilege('anon','public.ootd_cover_jobs','SELECT') or has_table_privilege('authenticated','public.ootd_cover_jobs','SELECT') then raise exception 'cover jobs exposed';end if;
 if has_function_privilege('anon','public.ootd_cover_enqueue_variant(uuid,uuid,text)','EXECUTE') or has_function_privilege('authenticated','public.ootd_cover_apply(uuid)','EXECUTE') then raise exception 'privileged RPC exposed';end if;
 select p.id into target from public.products p where p.status='active' and p.deleted_at is null and exists(select 1 from public.product_images i where i.product_id=p.id) limit 1;
 if target is null then raise exception 'fixture product missing';end if;
 select count(*) into before_count from public.product_images where product_id=target;
 declare square_job uuid:=gen_random_uuid();begin
  perform public.ootd_cover_enqueue_variant(target,square_job,'catalog_cover');
  if not exists(select 1 from public.ootd_cover_jobs where id=square_job and pipeline_version='catalog-square-v6' and output_width=1080 and output_height=1080) then raise exception 'square cover metadata invalid';end if;
  update public.ootd_cover_jobs set state='ready',fidelity='pass',output_height=1350 where id=square_job;
  if public.ootd_cover_apply(square_job)<>'invalid_dimensions' then raise exception 'portrait cover accepted';end if;
  update public.ootd_cover_jobs set state='failed' where id=square_job;
 end;
 perform public.ootd_cover_enqueue_variant(target,job,'social_thumbnail_vertical');
 if (select purpose from public.ootd_cover_jobs where id=job)<>'social_thumbnail_vertical' then raise exception 'purpose lost';end if;
 update public.ootd_cover_jobs set state='ready',fidelity='pass' where id=job;
 if public.ootd_cover_apply(job)<>'missing_media' then raise exception 'missing media accepted';end if;
 insert into storage.objects(id,bucket_id,name) values(gen_random_uuid(),'fashion-images',target::text||'/'||job::text||'-1080.webp'),(gen_random_uuid(),'fashion-images',target::text||'/'||job::text||'-360.webp');
 if public.ootd_cover_apply(job)<>'published' then raise exception 'social asset not completed';end if;
 if (select count(*) from public.product_images where product_id=target)<>before_count then raise exception 'social job changed catalog';end if;
 cached:=public.ootd_cover_enqueue_variant(target,gen_random_uuid(),'social_thumbnail_vertical');
 if cached<>job then raise exception 'cache not reused';end if;
 if cardinality(public.ootd_cover_social_media(target,'photo'))<>0 or cardinality(public.ootd_cover_social_media(target,'stories'))<>1 then raise exception 'wrong purpose exposed';end if;
 update public.products set updated_at=now()+interval '1 second' where id=target;
 if cardinality(public.ootd_cover_social_media(target,'stories'))<>0 then raise exception 'stale cache exposed';end if;
 begin perform public.ootd_cover_enqueue_variant(target,gen_random_uuid(),'unknown');raise exception 'invalid purpose accepted';exception when raise_exception then if sqlerrm='invalid purpose accepted' then raise;end if;end;
end $$;
rollback;
