-- Technical checks and Google index observations are separate datasets.
create table public.ootd_seo_monitor_reports(
 day date primary key,
 checked_at timestamptz not null default now(),
 report jsonb not null check(jsonb_typeof(report)='object' and octet_length(report::text)<=262144)
);
alter table public.ootd_seo_monitor_reports enable row level security;
revoke all on public.ootd_seo_monitor_reports from public,anon,authenticated,service_role;
grant select on public.ootd_seo_monitor_reports to authenticated;
grant select,insert,update,delete on public.ootd_seo_monitor_reports to service_role;
create policy ootd_seo_owner_read on public.ootd_seo_monitor_reports for select to authenticated using ((select public.ootd_team_owner()) is true);
