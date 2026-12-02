-- Isolated fixture only.
alter table public.categories add column slug text;
alter table public.products add column category_id uuid references public.categories(id);
insert into public.categories(id,slug) values('40000000-0000-4000-8000-000000000001','hijab');
update public.products set name='Pashmina Kaos Rayon',category_id='40000000-0000-4000-8000-000000000001' where id='20000000-0000-4000-8000-000000000001';
