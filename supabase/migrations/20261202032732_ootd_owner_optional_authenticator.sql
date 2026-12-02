-- Respect the existing per-account authenticator switch for Owner-only actions.
-- Owner identity, active session and live role are still mandatory.
create or replace function public.ootd_team_owner() returns boolean language sql stable security invoker set search_path='' as $$
 select ootd_private.is_owner() and (coalesce(auth.jwt()->>'aal','')='aal2' or (coalesce(auth.jwt()->>'aal','')='aal1' and not public.ootd_totp_required()))
$$;
revoke all on function public.ootd_team_owner() from public,anon;
grant execute on function public.ootd_team_owner() to authenticated;
-- Keep the existing security switch. Only a live admin may change their own preference;
-- disabling a previously enabled authenticator still requires a verified session.
create or replace function public.ootd_set_totp_required(required boolean) returns void language plpgsql security definer set search_path='' as $$
begin
 if required is null or not ootd_private.member() or coalesce(auth.jwt()->>'aal','') not in ('aal1','aal2') then raise insufficient_privilege;end if;
 if required then delete from public.admin_totp_preferences where account=auth.uid();
 else
  if public.ootd_totp_required() and coalesce(auth.jwt()->>'aal','')<>'aal2' then raise insufficient_privilege;end if;
  insert into public.admin_totp_preferences values(auth.uid()) on conflict do nothing;
 end if;
end $$;
revoke all on function public.ootd_set_totp_required(boolean) from public,anon;
grant execute on function public.ootd_set_totp_required(boolean) to authenticated;
