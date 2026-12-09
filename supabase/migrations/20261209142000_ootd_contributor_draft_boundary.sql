-- Restrict existing invited team members without changing owner membership or auth preferences.
-- The existing authenticated actor audit is the authority for product ownership.
-- A row-local proof permits INSERT ... RETURNING before the AFTER INSERT audit runs.
-- The proof is per product (not a reusable user identifier) and is never accepted from clients.
-- Legacy products continue using their existing authenticated creation audit.
alter table public.products add column studio_author_proof bytea;
create function ootd_private.stamp_product_author() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 if tg_op='INSERT' then
  new.studio_author_proof:=case when auth.uid() is not null
    then pg_catalog.sha256(pg_catalog.convert_to(auth.uid()::text || ':' || new.id::text,'UTF8'))
    else null end;
 else
  new.studio_author_proof:=old.studio_author_proof;
 end if;
 return new;
end $$;
revoke all on function ootd_private.stamp_product_author() from public,anon,authenticated;
create trigger studio_stamp_product_author before insert or update on public.products
 for each row execute function ootd_private.stamp_product_author();

create or replace function ootd_private.can_edit(target uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select ootd_private.member() and (
  ootd_private.is_owner() or exists(
   select 1 from public.products p
   join public.catalog_activity a on a.product_id=p.id and a.action='create'
   where p.id=target and a.actor_id=auth.uid()
     and p.status='draft' and p.deleted_at is null and p.first_published_at is null
  )
 )
$$;

-- Restrictive policies compose with existing membership/MFA and public catalog policies.
-- Check the NEW row too: owning a draft never grants permission to publish or archive it.
create policy studio_contributor_insert on public.products as restrictive for insert to authenticated
 with check ((select ootd_private.is_owner()) or
  ((select ootd_private.member()) and status='draft' and deleted_at is null and first_published_at is null));
create policy studio_contributor_update on public.products as restrictive for update to authenticated
 using ((select ootd_private.is_owner()) or
  (status='draft' and deleted_at is null and first_published_at is null))
 with check ((select ootd_private.is_owner()) or
  (status='draft' and deleted_at is null and first_published_at is null));
create policy studio_contributor_read on public.products as restrictive for select to authenticated
 using (
  coalesce((select auth.jwt())->'app_metadata'->>'role','') <> 'admin'
  or (select ootd_private.is_owner())
  or (status='draft' and deleted_at is null and first_published_at is null and
      studio_author_proof=pg_catalog.sha256(pg_catalog.convert_to(auth.uid()::text || ':' || id::text,'UTF8')))
  or ootd_private.can_edit(id)
  or (status in ('active','soldout') and deleted_at is null
      and exists(select 1 from public.categories c where c.id=products.category_id and c.is_visible))
 );

-- Media metadata follows product visibility; the existing write/storage policies
-- already use can_edit/can_edit_path and now inherit the draft-only restriction.
create policy studio_contributor_photo_read on public.product_images as restrictive for select to authenticated
 using (coalesce((select auth.jwt())->'app_metadata'->>'role','') <> 'admin'
  or (select ootd_private.is_owner())
  or exists(select 1 from public.products p where p.id=product_images.product_id));
create function ootd_private.can_view_catalog_path(path text) returns boolean
language sql stable security invoker set search_path='' as $$
 select case when split_part(path,'/',1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
 then exists(select 1 from public.products p where p.id=split_part(path,'/',1)::uuid)
 else false end
$$;
revoke all on function ootd_private.can_view_catalog_path(text) from public,anon;
grant execute on function ootd_private.can_view_catalog_path(text) to authenticated;
create policy studio_contributor_media_read on storage.objects as restrictive for select to authenticated
 using (bucket_id not in ('fashion-images','product-videos')
  or coalesce((select auth.jwt())->'app_metadata'->>'role','') <> 'admin'
  or (select ootd_private.is_owner())
  or ootd_private.can_view_catalog_path(name));

-- Contributor activity is private to the actor. The owner retains the full history.
drop policy catalog_activity_admin on public.catalog_activity;
create policy catalog_activity_admin on public.catalog_activity for select to authenticated using (
 (select ootd_private.member()) and (coalesce((select auth.jwt())->>'aal','')='aal2' or not (select public.ootd_totp_required()))
 and (actor_id=(select auth.uid()) or (select ootd_private.is_owner()))
);
create policy studio_contributor_settings_read on public.settings as restrictive for select to authenticated
 using (coalesce((select auth.jwt())->'app_metadata'->>'role','') <> 'admin'
  or (select ootd_private.is_owner())
  or key in ('hero_title','hero_description','affiliate_disclosure','quick_filters'));
