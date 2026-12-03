-- Global Studio entrance preference; no change to product RLS, auth or Edge permissions.
create table public.ootd_studio_login_mode (
 id boolean primary key default true check(id),
 login_required boolean not null default true,
 updated_at timestamptz not null default now()
);
insert into public.ootd_studio_login_mode(id) values(true);
alter table public.ootd_studio_login_mode enable row level security;
revoke all on public.ootd_studio_login_mode from public,anon,authenticated;
create function public.ootd_studio_login_required() returns boolean language sql stable security definer set search_path='' as $$
 select coalesce((select login_required from public.ootd_studio_login_mode where id),true)
$$;
create function public.ootd_set_studio_login_required(required boolean) returns boolean language plpgsql security definer set search_path='' as $$
begin
 if required is null or not public.ootd_team_owner() then raise insufficient_privilege;end if;
 update public.ootd_studio_login_mode set login_required=required,updated_at=now() where id;
 return found;
end $$;
revoke all on function public.ootd_studio_login_required(),public.ootd_set_studio_login_required(boolean) from public,anon,authenticated;
grant execute on function public.ootd_studio_login_required() to anon,authenticated;
grant execute on function public.ootd_set_studio_login_required(boolean) to authenticated;
