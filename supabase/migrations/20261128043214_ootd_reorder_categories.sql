create function public.reorder_categories(previous_ids uuid[],ordered_ids uuid[]) returns void
language plpgsql security invoker set search_path='' as $$
declare current_ids uuid[];
begin
  if (select auth.jwt()->'app_metadata'->>'role') is distinct from 'admin'
    or (select auth.jwt()->>'aal') is distinct from 'aal2' then raise insufficient_privilege; end if;
  perform id from public.categories order by id for update;
  select array_agg(id order by position,name,id) into current_ids from public.categories;
  if current_ids is distinct from previous_ids or ordered_ids is null or
    cardinality(ordered_ids) is distinct from cardinality(current_ids) or
    not (current_ids <@ ordered_ids and ordered_ids <@ current_ids) then raise exception 'Categories changed'; end if;
  update public.categories c set position=o.n from unnest(ordered_ids) with ordinality as o(id,n)
    where c.id=o.id and c.position<>o.n;
end $$;
revoke all on function public.reorder_categories(uuid[],uuid[]) from public,anon;
grant execute on function public.reorder_categories(uuid[],uuid[]) to authenticated;
