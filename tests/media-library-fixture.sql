-- Isolated fixture extensions only.
alter table public.product_images add column position integer not null default 0;
alter table public.product_images add constraint product_images_six_slots check(position<6);
alter table storage.objects add column metadata jsonb;
create policy product_video_view on storage.objects for select using(bucket_id='product-videos');
update public.products set video_path=id::text||'/30000000-0000-4000-8000-000000000009.mp4' where id='20000000-0000-4000-8000-000000000001';
