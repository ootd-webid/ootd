begin;
set local role anon;
do $$ begin
 if not public.ootd_studio_login_required() then raise exception 'login not required by default';end if;
 if has_function_privilege('anon','public.ootd_set_studio_login_required(boolean)','execute') or has_table_privilege('anon','public.ootd_studio_login_mode','update') then raise exception 'anonymous settings write';end if;
end $$;
reset role;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000002","app_metadata":{"role":"admin"},"aal":"aal2","session_id":"10000000-0000-4000-8000-000000000002"}',true);
do $$ begin
 begin perform public.ootd_set_studio_login_required(false);raise exception 'non-owner changed mode';exception when insufficient_privilege then null;end;
end $$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000001","app_metadata":{"role":"admin"},"aal":"aal2","session_id":"10000000-0000-4000-8000-000000000001"}',true);
do $$ begin
 if not public.ootd_set_studio_login_required(false) then raise exception 'owner OFF write failed';end if;
 if public.ootd_studio_login_required() then raise exception 'owner OFF read failed';end if;
end $$;
reset role;
set local role anon;
do $$ begin
 if public.ootd_studio_login_required() then raise exception 'public mode not visible';end if;
 if has_table_privilege('anon','public.ootd_studio_login_mode','select') then raise exception 'table exposed';end if;
end $$;
reset role;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000001","app_metadata":{"role":"admin"},"aal":"aal2","session_id":"10000000-0000-4000-8000-000000000001"}',true);
do $$ begin
 if not public.ootd_set_studio_login_required(true) then raise exception 'owner ON write failed';end if;
 if not public.ootd_studio_login_required() then raise exception 'owner ON read failed';end if;
end $$;
rollback;
