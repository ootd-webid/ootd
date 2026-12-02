-- Isolated CI database omits storefront columns; mirror their production types for sync verification.
alter table public.products add column if not exists sizes jsonb not null default '[]',add column if not exists colors jsonb not null default '[]';
alter table public.product_images add column if not exists alt text;
