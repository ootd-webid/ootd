alter table public.product_images add constraint product_images_six_slots check (position < 6),
  add constraint product_images_unique_slot unique(product_id,position) deferrable initially immediate;

create function public.reorder_product_images(product uuid, previous_ids uuid[], ordered_ids uuid[])
returns void language plpgsql security invoker set search_path='' as $$
declare current_ids uuid[];
begin
  perform 1 from public.products where id=product and deleted_at is null for update;
  if not found then raise exception 'Product unavailable'; end if;
  select array_agg(id order by position) into current_ids from public.product_images where product_id=product;
  if current_ids is distinct from previous_ids or cardinality(ordered_ids) is distinct from cardinality(current_ids)
    or ordered_ids is null or not (current_ids <@ ordered_ids and ordered_ids <@ current_ids) then
    raise exception 'Gallery changed';
  end if;
  update public.product_images i set position=o.n-1 from unnest(ordered_ids) with ordinality as o(id,n)
    where i.product_id=product and i.id=o.id;
end $$;
revoke all on function public.reorder_product_images(uuid,uuid[],uuid[]) from public,anon;
grant execute on function public.reorder_product_images(uuid,uuid[],uuid[]) to authenticated;
