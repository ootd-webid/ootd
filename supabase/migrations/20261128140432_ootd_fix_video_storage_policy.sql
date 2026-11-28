alter policy product_video_view on storage.objects using (
 bucket_id='product-videos' and exists (
 select 1 from public.products p where p.video_path=storage.objects.name
 and p.status in ('active','soldout') and p.deleted_at is null
 )
);
