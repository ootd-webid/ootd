create table public.admin_totp_preferences (
 account uuid primary key references auth.users(id) on delete cascade
);
alter table public.admin_totp_preferences enable row level security;
revoke all on public.admin_totp_preferences from public, anon, authenticated;
create function public.ootd_totp_required() returns boolean
language sql stable security definer set search_path='' as $$
 select not exists(select from public.admin_totp_preferences where account=auth.uid())
$$;
create function public.ootd_set_totp_required(required boolean) returns void
language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or ((select auth.jwt())->'app_metadata'->>'role') is distinct from 'admin' or required is null
 then raise insufficient_privilege; end if;
 if required then delete from public.admin_totp_preferences where account=auth.uid();
 else
  if ((select auth.jwt())->>'aal') is distinct from 'aal2' then raise insufficient_privilege; end if;
  insert into public.admin_totp_preferences values(auth.uid()) on conflict do nothing;
 end if;
end $$;
revoke all on function public.ootd_totp_required(), public.ootd_set_totp_required(boolean) from public,anon;
grant execute on function public.ootd_totp_required(), public.ootd_set_totp_required(boolean) to authenticated;
do $$
declare p record; expression text; check_expression text; f record; definition text;
begin
 for p in select * from pg_policies where policyname in ('ootd_admin_requires_mfa','catalog_activity_admin','product_video_admin') loop
  expression:=regexp_replace(p.qual, '([[:space:]])AND[[:space:]]', '\1AND ', 'g');
  expression:=replace(expression, ' = ''aal2''::text)', ' = ''aal2''::text OR NOT (SELECT public.ootd_totp_required()))');
  if expression=p.qual then raise exception 'MFA policy did not match: %',p.policyname; end if;
  check_expression:=replace(p.with_check, ' = ''aal2''::text)', ' = ''aal2''::text OR NOT (SELECT public.ootd_totp_required()))');
  execute format('alter policy %I on %I.%I using (%s)%s',p.policyname,p.schemaname,p.tablename,expression,
    case when check_expression is null then '' else format(' with check (%s)',check_expression) end);
 end loop;
 for f in select oid from pg_proc where pronamespace='public'::regnamespace and proname in ('reorder_categories','save_outfit_editor') loop
  definition:=pg_get_functiondef(f.oid);
  execute replace(definition,'or (select auth.jwt()->>''aal'') is distinct from ''aal2''','or ((select auth.jwt()->>''aal'') is distinct from ''aal2'' and public.ootd_totp_required())');
  definition:=pg_get_functiondef(f.oid);
  execute replace(definition,'or ((select auth.jwt())->>''aal'') is distinct from ''aal2''','or (((select auth.jwt())->>''aal'') is distinct from ''aal2'' and public.ootd_totp_required())');
 end loop;
end $$;
