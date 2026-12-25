create table if not exists ootd_private.cron_daily_totals (
  day date not null,
  job_name text not null,
  runs bigint not null,
  succeeded bigint not null,
  failed bigint not null,
  runtime_ms bigint not null,
  primary key (day, job_name)
);
alter table ootd_private.cron_daily_totals enable row level security;

create table if not exists ootd_private.cron_dispatch_daily (
  day date not null,
  job_name text not null,
  checks bigint not null,
  dispatched bigint not null,
  primary key (day, job_name)
);
alter table ootd_private.cron_dispatch_daily enable row level security;

create or replace function ootd_private.capacity_cron_tick(job_name_value text)
returns void language plpgsql set search_path = '' as $$
declare request_id bigint;
begin
  case job_name_value
    when 'ootd-drive-archive' then request_id := public.ootd_drive_tick();
    when 'ootd-cover-automation' then request_id := public.ootd_cover_tick();
    else raise exception 'unknown_capacity_job';
  end case;
  insert into ootd_private.cron_dispatch_daily as daily (day, job_name, checks, dispatched)
  values ((now() at time zone 'Asia/Jakarta')::date, job_name_value, 1, (request_id is not null)::int)
  on conflict (day, job_name) do update
  set checks = daily.checks + excluded.checks, dispatched = daily.dispatched + excluded.dispatched;
end;
$$;

create or replace function ootd_private.capacity_cron_retention()
returns void language plpgsql set search_path = '' as $$
declare cutoff timestamptz := (((now() at time zone 'Asia/Jakarta')::date - 14)::timestamp at time zone 'Asia/Jakarta');
begin
  insert into ootd_private.cron_daily_totals (day, job_name, runs, succeeded, failed, runtime_ms)
  select (r.start_time at time zone 'Asia/Jakarta')::date, j.jobname, count(*),
         count(*) filter (where r.status = 'succeeded'), count(*) filter (where r.status = 'failed'),
         coalesce(round(sum(extract(epoch from r.end_time - r.start_time)) * 1000), 0)::bigint
  from cron.job_run_details r join cron.job j using (jobid)
  where j.jobname like 'ootd-%' and r.start_time < cutoff and r.end_time is not null
  group by 1, 2
  on conflict (day, job_name) do nothing;

  delete from cron.job_run_details r using cron.job j, ootd_private.cron_daily_totals a
  where r.jobid = j.jobid and a.job_name = j.jobname
    and a.day = (r.start_time at time zone 'Asia/Jakarta')::date
    and r.start_time < cutoff and r.end_time is not null and r.status = 'succeeded';
end;
$$;

-- Owner-only aggregate for Studio, using the same account and MFA gate as Analytics.
create or replace function ootd_private.studio_capacity()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or public.ootd_team_owner() is distinct from true then
    raise insufficient_privilege;
  end if;
  return jsonb_build_object(
    'database_bytes', pg_database_size(current_database()),
    'cron_bytes', pg_total_relation_size('cron.job_run_details'),
    'cron_runs', (select count(*) from cron.job_run_details r join cron.job j using (jobid)
      where j.jobname like 'ootd-%' and r.start_time >= now() - interval '24 hours'),
    'storage_bytes', (select coalesce(sum((metadata->>'size')::bigint), 0) from storage.objects),
    'buckets', (select coalesce(jsonb_agg(b order by b.bytes desc, b.name), '[]'::jsonb) from (
      select bucket_id as name, count(*) as objects, coalesce(sum((metadata->>'size')::bigint), 0) as bytes
      from storage.objects group by bucket_id) b),
    'dispatch', (select coalesce(jsonb_agg(d order by d.job_name), '[]'::jsonb) from (
      select job_name, checks, dispatched from ootd_private.cron_dispatch_daily
      where day = (now() at time zone 'Asia/Jakarta')::date) d)
  );
end;
$$;

create or replace function public.ootd_studio_capacity()
returns jsonb language sql stable security invoker set search_path = '' as $$
  select ootd_private.studio_capacity()
$$;

revoke all on function ootd_private.capacity_cron_tick(text), ootd_private.capacity_cron_retention() from public, anon, authenticated, service_role;
revoke all on function ootd_private.studio_capacity(), public.ootd_studio_capacity() from public, anon, authenticated, service_role;
grant execute on function ootd_private.studio_capacity(), public.ootd_studio_capacity() to authenticated;

-- Preserve the cover stage timing. Drive can wait for the next three-minute check.
select cron.alter_job(jobid, schedule := '*/3 * * * *',
  command := 'select ootd_private.capacity_cron_tick(''ootd-drive-archive'')')
from cron.job where jobname = 'ootd-drive-archive';
select cron.alter_job(jobid, command := 'select ootd_private.capacity_cron_tick(''ootd-cover-automation'')')
from cron.job where jobname = 'ootd-cover-automation';

-- Keep fourteen full WIB days of successful runs and retain individual failures.
select cron.schedule('ootd-cron-retention', '37 20 * * *', 'select ootd_private.capacity_cron_retention()');
