alter table public.products add column audience text not null default 'unknown' constraint products_audience_check check (audience in ('men','women','kids','unisex','unknown'));
update public.products p set audience='women' from public.categories c where p.category_id=c.id and p.deleted_at is null and ((c.slug='gamis' and p.name ~* '(bumil|busui)') or (c.slug='abaya' and p.name ilike 'MAHREEN ABAYA TURKEY%'));
comment on column public.products.audience is 'Intended fashion audience; unknown indicates insufficient evidence, not unisex.';
