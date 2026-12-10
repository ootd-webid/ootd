-- Studio contributors can see only their own products. Public catalog sessions use public policies.
create function ootd_private.studio_authored_product(target uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and exists (
  select 1 from public.products p
  where p.id=target and (
   p.studio_author_proof=pg_catalog.sha256(pg_catalog.convert_to(auth.uid()::text||':'||target::text,'UTF8'))
   or exists(select 1 from public.catalog_activity a where a.product_id=target and a.actor_id=auth.uid() and a.action='create')
  )
 )
$$;
revoke all on function ootd_private.studio_authored_product(uuid) from public,anon;
grant execute on function ootd_private.studio_authored_product(uuid) to authenticated;

alter policy studio_contributor_read on public.products to authenticated using (
 coalesce((select auth.jwt())->'app_metadata'->>'role','')<>'admin'
 or (select ootd_private.is_owner())
 or (deleted_at is null and (select ootd_private.member()) and (
   studio_author_proof=pg_catalog.sha256(pg_catalog.convert_to((select auth.uid())::text||':'||id::text,'UTF8'))
   or ootd_private.studio_authored_product(id)
 ))
);
