-- Isolated CI database only: earlier fixtures intentionally omit catalog display fields.
alter table public.products add column if not exists category_id uuid;
alter table public.products add column if not exists marketplace text;
alter table public.categories add column if not exists name text;
