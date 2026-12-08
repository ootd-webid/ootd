begin;
-- The isolated fixture does not apply the original gallery-slot migration.
-- Match the deferrable production constraint before testing atomic cover apply.
do $$ begin
 if not exists(select 1 from pg_constraint where conrelid='public.product_images'::regclass and conname='product_images_unique_slot') then
  alter table public.product_images add constraint product_images_unique_slot unique(product_id,position) deferrable initially immediate;
 end if;
end $$;
do $$
declare p uuid;j uuid:=gen_random_uuid();photo uuid;n integer;originals uuid[];
begin
 select pr.id into p from public.products pr where pr.status='active' and pr.deleted_at is null and exists(select 1 from public.product_images i where i.product_id=pr.id) limit 1;
 if p is null then raise exception 'fixture missing';end if;
 select count(*) into n from public.product_images where product_id=p;
 if n>=10 then raise exception 'unexpected fixture';end if;
 for i in n..58 loop
  photo:=gen_random_uuid();
  insert into public.product_images(id,product_id,url,position,alt) values(photo,p,p::text||'/'||photo::text||'-1080.webp',i,'Original fixture');
 end loop;
 update public.products set first_published_at=now() where id=p;
 select array_agg(id order by position,id) into originals from public.product_images where product_id=p;
 if cardinality(originals)<>59 then raise exception 'original count';end if;
 if ootd_private.cover_recovery_candidate(now()-interval '1 hour') is distinct from p then raise exception 'expanded source gallery not eligible';end if;
 perform public.ootd_cover_enqueue_variant(p,j,'catalog_cover');
 update public.ootd_cover_jobs set state='ready',fidelity='pass' where id=j;
 insert into storage.objects(id,bucket_id,name) values(gen_random_uuid(),'fashion-images',p::text||'/'||j::text||'-1080.webp'),(gen_random_uuid(),'fashion-images',p::text||'/'||j::text||'-360.webp');
 if public.ootd_cover_apply(j)<>'published' then raise exception 'expanded cover apply failed';end if;
 if (select count(*) from public.product_images where product_id=p)<>60 then raise exception 'cover count';end if;
 if (select count(*) from public.product_images where product_id=p and id=any(originals))<>59 then raise exception 'originals lost';end if;
 if not exists(select 1 from public.product_images where product_id=p and id=j and position=0) then raise exception 'cover position';end if;
 if has_function_privilege('authenticated','public.ootd_cover_enqueue(uuid,uuid)','execute') or has_function_privilege('authenticated','ootd_private.cover_recovery_candidate(timestamptz)','execute') then raise exception 'RPC exposed';end if;
end $$;
rollback;
