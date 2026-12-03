-- Preserve existing receipts and keep all checkpoint state service-only.
alter table public.ootd_social_publications
 add column instagram_container_children text[],
 drop constraint ootd_instagram_container_checkpoint_check,
 add constraint ootd_instagram_container_checkpoint_check check (
  (instagram_container_id is null and instagram_container_asset is null and instagram_container_children is null)
  or (
   platform in ('instagram_reels','instagram_feed')
   and instagram_container_asset is not null
   and (instagram_container_id is null or instagram_container_id ~ '^[0-9_]{1,100}$')
   and (instagram_container_id is not null or instagram_container_children is not null)
   and (
    (platform='instagram_reels' and instagram_container_children is null and instagram_container_asset ~ '^/storage/v1/object/sign/ootd-social-media/[a-f0-9-]{36}/[a-f0-9-]{36}\.mp4$')
    or (platform='instagram_feed' and instagram_container_asset ~ '^/storage/v1/object/sign/ootd-social-media/[a-f0-9-]{36}/[a-f0-9-]{36}\.jpg(,/storage/v1/object/sign/ootd-social-media/[a-f0-9-]{36}/[a-f0-9-]{36}\.jpg){0,9}$')
   )
   and (instagram_container_children is null or (
     platform='instagram_feed' and cardinality(instagram_container_children) between 1 and 10
     and array_position(instagram_container_children,null) is null
     and array_to_string(instagram_container_children,',') ~ '^[0-9_]{1,100}(,[0-9_]{1,100}){0,9}$'
   ))
  )
 );
create index if not exists ootd_market_sync_log_product_idx on public.ootd_market_sync_log(product_id);
