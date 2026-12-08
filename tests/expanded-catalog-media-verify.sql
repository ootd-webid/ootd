begin;
do $$ declare p uuid:='20000000-0000-4000-8000-000000000001'; paths text[];begin
 select array_agg(p::text||'/30000000-0000-4000-8000-'||lpad(n::text,12,'0')||'.mp4' order by n) into paths from generate_series(1,11) n;
 if not public.ootd_valid_video_paths(p,paths[1:10]) or public.ootd_valid_video_paths(p,paths) then raise exception 'Video bounds incorrect';end if;
 update public.products set video_paths=paths[1:10] where id=p;
 if (select cardinality(video_paths) from public.products where id=p) is distinct from 10 then raise exception 'Ten videos rejected';end if;
 begin update public.products set video_paths=paths where id=p;raise exception 'Eleventh video accepted';exception when check_violation then null;end;
 if not exists(select 1 from pg_constraint where conrelid='public.product_images'::regclass and conname='product_images_sixty_slots' and pg_get_constraintdef(oid) like '%position < 60%') then raise exception 'Photo bound incorrect';end if;
end $$;
rollback;
