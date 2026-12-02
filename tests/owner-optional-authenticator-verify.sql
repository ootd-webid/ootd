-- Test both preference values, Owner session, non-owner and revoked session.
set role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000001","app_metadata":{"role":"admin"},"aal":"aal2","session_id":"10000000-0000-4000-8000-000000000001"}',false);
do $$ begin
 if not public.ootd_team_owner() then raise exception 'Verified owner blocked';end if;
 perform public.ootd_set_totp_required(false);
end $$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000001","app_metadata":{"role":"admin"},"aal":"aal1","session_id":"10000000-0000-4000-8000-000000000001"}',false);
do $$ begin
 if public.ootd_totp_required() or not public.ootd_team_owner() then raise exception 'OFF still requires MFA';end if;
 perform public.ootd_set_totp_required(true);
 if not public.ootd_totp_required() or public.ootd_team_owner() then raise exception 'ON not enforced';end if;
 begin perform public.ootd_set_totp_required(false);raise exception 'Unverified MFA disable allowed';exception when insufficient_privilege then null;end;
end $$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000002","app_metadata":{"role":"admin"},"aal":"aal2","session_id":"10000000-0000-4000-8000-000000000002"}',false);
do $$ begin if public.ootd_team_owner() then raise exception 'Nonowner accepted';end if;end $$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000001","app_metadata":{"role":"admin"},"aal":"aal2","session_id":"10000000-0000-4000-8000-000000000001"}',false);
do $$ begin perform public.ootd_set_totp_required(false);end $$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000001","app_metadata":{"role":"admin"},"aal":"aal1","session_id":"10000000-0000-4000-8000-000000000099"}',false);
do $$ begin if public.ootd_team_owner() then raise exception 'Revoked session accepted';end if;begin perform public.ootd_set_totp_required(true);raise exception 'Revoked preference update accepted';exception when insufficient_privilege then null;end;end $$;
reset role;
select 'PASS optional owner MFA, session revocation, authorization and preference toggle' as result;
