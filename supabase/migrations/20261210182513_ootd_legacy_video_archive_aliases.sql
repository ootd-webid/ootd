-- Private immutable identity mapping for future versioned web assets.
-- No rows are inserted by this migration. Only service_role may resolve aliases.
create table if not exists ootd_private.legacy_video_archive_aliases(
 product_id uuid not null references public.products(id) on delete cascade,
 web_asset_id uuid not null,
 original_asset_id uuid not null,
 archive_key text not null references public.ootd_drive_objects(archive_key) on delete restrict,
 created_at timestamptz not null default now(),
 primary key(product_id,web_asset_id),
 unique(product_id,original_asset_id),
 check(web_asset_id<>original_asset_id),
 check(archive_key='asset:'||product_id::text||':video:'||original_asset_id::text)
);
alter table ootd_private.legacy_video_archive_aliases enable row level security;
revoke all on table ootd_private.legacy_video_archive_aliases from public,anon,authenticated,service_role;
grant select on table ootd_private.legacy_video_archive_aliases to service_role;
create or replace function public.ootd_legacy_video_archive_aliases(target uuid)
returns jsonb language sql stable security invoker set search_path to '' as $$
 select coalesce(jsonb_object_agg(a.web_asset_id::text,a.original_asset_id::text),'{}'::jsonb)
 from ootd_private.legacy_video_archive_aliases a
 where a.product_id=target
$$;
revoke all on function public.ootd_legacy_video_archive_aliases(uuid) from public,anon,authenticated;
grant execute on function public.ootd_legacy_video_archive_aliases(uuid) to service_role;
