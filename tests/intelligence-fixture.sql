-- Isolated PostgreSQL only. Mirror production columns and cron catalog tables.
alter table public.products add column if not exists slug text;
update public.products set slug='fixture-'||id::text where slug is null;
create table if not exists cron.job(jobid bigint primary key,jobname text,active boolean);
create table if not exists cron.job_run_details(jobid bigint,status text,start_time timestamptz);
