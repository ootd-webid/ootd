-- Read-only live production contract. Run as a privileged audit connection.
-- No data, settings, roles or publication state are changed.
BEGIN READ ONLY;
DO $audit$
BEGIN
 IF EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('r','p') AND NOT c.relrowsecurity) THEN
  RAISE EXCEPTION 'public table without RLS';
 END IF;
 IF EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('r','p') AND NOT EXISTS (SELECT 1 FROM pg_policy p WHERE p.polrelid=c.oid) AND
 (has_table_privilege('anon',c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') OR has_table_privilege('authenticated',c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') OR has_any_column_privilege('anon',c.oid,'SELECT,INSERT,UPDATE,REFERENCES') OR has_any_column_privilege('authenticated',c.oid,'SELECT,INSERT,UPDATE,REFERENCES'))) THEN
  RAISE EXCEPTION 'policyless public table grants to client roles';
 END IF;
 IF EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.prosecdef AND has_function_privilege('anon',p.oid,'EXECUTE') AND p.oid<>'public.ootd_studio_login_required()'::regprocedure) THEN
  RAISE EXCEPTION 'unexpected anonymous definer RPC';
 END IF;
 IF EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.prosecdef AND (has_function_privilege('anon',p.oid,'EXECUTE') OR has_function_privilege('authenticated',p.oid,'EXECUTE')) AND NOT coalesce('search_path=""'=ANY(p.proconfig),false)) THEN
  RAISE EXCEPTION 'client definer RPC without empty search path';
 END IF;
END $audit$;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000099","app_metadata":{"role":"admin"},"aal":"aal2","session_id":"00000000-0000-4000-8000-000000000099"}',true);
DO $audit$
BEGIN
 IF public.ootd_team_owner() IS DISTINCT FROM false THEN RAISE EXCEPTION 'invalid_session_accepted'; END IF;
 BEGIN PERFORM public.ootd_analytics_report(current_date,current_date,NULL); RAISE EXCEPTION 'analytics_owner_guard_failed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.ootd_operations_readiness_report(); RAISE EXCEPTION 'operations_owner_guard_failed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.ootd_set_studio_login_required(true); RAISE EXCEPTION 'login_owner_guard_failed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.ootd_set_totp_required(false); RAISE EXCEPTION 'totp_membership_guard_failed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $audit$;
RESET ROLE;
SELECT 'PASS live security contract' AS result;
ROLLBACK;
