-- Restrict authenticated admin sessions independently of the client UI.
do $$
declare rel text;
begin
  foreach rel in array array['public.categories','public.products','public.product_images','public.outfit_sets','public.outfit_set_items','public.settings','public.clicks','public.visits','storage.objects'] loop
    execute format($policy$
      create policy ootd_admin_requires_mfa on %s as restrictive for all to authenticated
      using ((select auth.jwt()->'app_metadata'->>'role') is distinct from 'admin'
             or (select auth.jwt()->>'aal') = 'aal2')
      with check ((select auth.jwt()->'app_metadata'->>'role') is distinct from 'admin'
             or (select auth.jwt()->>'aal') = 'aal2')
    $policy$, rel);
  end loop;
end $$;
