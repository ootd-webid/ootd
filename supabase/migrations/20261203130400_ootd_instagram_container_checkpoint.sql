-- Private service-only ledger: keep Instagram creation ID separate from published media ID.
alter table public.ootd_social_publications
 add column instagram_container_id text,
 add column instagram_container_asset text,
 add constraint ootd_instagram_container_checkpoint_check check (
  (instagram_container_id is null and instagram_container_asset is null) or
  (platform='instagram_reels' and instagram_container_id is not null and instagram_container_id ~ '^[0-9_]{1,100}$'
   and instagram_container_asset is not null and instagram_container_asset ~ '^/storage/v1/object/sign/ootd-social-media/[a-f0-9-]{36}/[a-f0-9-]{36}\.mp4$')
 );
