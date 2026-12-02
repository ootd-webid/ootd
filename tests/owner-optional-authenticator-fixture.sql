-- Stand-in for the existing account preference migration, isolated fixture only.
create table public.admin_totp_preferences(account uuid primary key references auth.users(id) on delete cascade);
alter table public.admin_totp_preferences enable row level security;
revoke all on public.admin_totp_preferences from public,anon,authenticated;
create or replace function public.ootd_totp_required() returns boolean language sql stable security definer set search_path='' as $$
 select not exists(select 1 from public.admin_totp_preferences where account=auth.uid())
$$;
