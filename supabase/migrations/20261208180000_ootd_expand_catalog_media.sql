-- Expand upload capacity without changing existing assets or their order.
alter table public.product_images drop constraint product_images_ten_slots;
alter table public.product_images add constraint product_images_sixty_slots check(position < 60);
create or replace function public.ootd_valid_video_paths(product uuid,paths text[]) returns boolean language sql immutable set search_path='' as $$
select cardinality(paths)<=10 and not exists(select 1 from unnest(paths) v where v is null or v !~ ('^'||product::text||'/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.](mp4|webm)$')) and cardinality(paths)=(select count(distinct v) from unnest(paths) v)
$$;
create or replace function ootd_private.sync_video_paths() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if tg_op='INSERT' then
   if cardinality(new.video_paths)=0 and new.video_path is not null then new.video_paths:=array[new.video_path];end if;
 elsif new.video_paths is not distinct from old.video_paths and new.video_path is distinct from old.video_path then
   if new.video_path is null then new.video_paths:=array[]::text[];
   else new.video_paths:=array[new.video_path]||array(select v from unnest(old.video_paths) v where v<>new.video_path limit 9);end if;
 end if;
 new.video_path:=new.video_paths[1];return new;
end $$;
