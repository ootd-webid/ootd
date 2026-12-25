create table public.ootd_video_content_plans (
 id uuid primary key default gen_random_uuid(),
 product_id uuid not null references public.products(id) on delete cascade,
 created_by uuid not null references auth.users(id) on delete cascade,
 plan jsonb not null check (jsonb_typeof(plan) = 'object' and plan->>'version' = '1' and octet_length(plan::text) <= 20000),
 created_at timestamptz not null default now()
);
create index ootd_video_content_plans_owner_product_idx on public.ootd_video_content_plans(created_by,product_id,created_at desc);
alter table public.ootd_video_content_plans enable row level security;
revoke all on public.ootd_video_content_plans from public, anon, authenticated;
grant select, insert on public.ootd_video_content_plans to authenticated;
grant all on public.ootd_video_content_plans to service_role;
create policy "Read own product plans" on public.ootd_video_content_plans for select to authenticated using (
 created_by = (select auth.uid()) and (select auth.jwt())->'app_metadata'->>'role' = 'admin'
 and (select public.ootd_studio_access())
 and ((select auth.jwt())->>'aal' = 'aal2' or not (select public.ootd_totp_required()))
 and public.ootd_can_edit_product(product_id)
);
create policy "Insert own product plans" on public.ootd_video_content_plans for insert to authenticated with check (
 created_by = (select auth.uid()) and (select auth.jwt())->'app_metadata'->>'role' = 'admin'
 and (select public.ootd_studio_access())
 and ((select auth.jwt())->>'aal' = 'aal2' or not (select public.ootd_totp_required()))
 and public.ootd_can_edit_product(product_id)
);
