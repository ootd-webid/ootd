-- Isolated fixture: production already has category_id.
alter table public.products add column if not exists category_id uuid references public.categories(id);
