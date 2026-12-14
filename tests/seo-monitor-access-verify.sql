begin;
insert into public.ootd_seo_monitor_reports(day,report) values(current_date,'{"version":1}');
do $test$
begin
 if has_table_privilege('anon','public.ootd_seo_monitor_reports','select') or has_table_privilege('authenticated','public.ootd_seo_monitor_reports','insert') or has_table_privilege('authenticated','public.ootd_seo_monitor_reports','update') or has_table_privilege('authenticated','public.ootd_seo_monitor_reports','delete') then raise exception 'SEO report grants too broad';end if;
end $test$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000001","email":"ootd.web.id@gmail.com","app_metadata":{"role":"admin"},"aal":"aal2","session_id":"10000000-0000-4000-8000-000000000001"}',true);
set local role authenticated;
do $test$ begin if (select count(*) from public.ootd_seo_monitor_reports)<>1 then raise exception 'Owner cannot read SEO report';end if;end $test$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000002","email":"member@example.invalid","app_metadata":{"role":"admin"},"aal":"aal2","session_id":"10000000-0000-4000-8000-000000000002"}',true);
do $test$ begin if exists(select 1 from public.ootd_seo_monitor_reports) then raise exception 'Contributor sees SEO reports';end if;end $test$;
rollback;
