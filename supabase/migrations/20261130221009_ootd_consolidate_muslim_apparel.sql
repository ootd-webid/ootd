insert into public.categories(name,slug,position,is_visible) values ('Busana Muslim','busana-muslim',20,true) on conflict (slug) do update set is_visible=true;
update public.products p set category_id=target.id from public.categories old,public.categories target where old.slug in ('gamis','abaya') and target.slug='busana-muslim' and p.category_id=old.id;
update public.categories set is_visible=false where slug in ('gamis','abaya');
