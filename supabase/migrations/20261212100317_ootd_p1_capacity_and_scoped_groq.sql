-- P1: remove only dormant cache-job records, preserve all media and delivery receipts.
create or replace function ootd_private.prune_dormant_media_jobs()
returns integer language plpgsql set search_path to '' as $$
declare n integer;
begin
 if not pg_try_advisory_xact_lock(20261203,92) then return 0;end if;
 delete from public.ootd_social_media_jobs j where j.state='queued' and j.lease is null and j.output_path is null
 and j.updated_at<now()-interval '24 hours'
 and not exists(select 1 from ootd_private.social_media_refs(true) r where r.bucket=j.source_bucket and r.path=j.source_path and r.purpose=j.purpose);
 get diagnostics n=row_count;return n;
end $$;
revoke all on function ootd_private.prune_dormant_media_jobs() from public,anon,authenticated;
grant execute on function ootd_private.prune_dormant_media_jobs() to service_role;
-- Keep exact-minute publisher, social drafts, market and Journal schedules intact.
select cron.alter_job(jobid,schedule:='1-59/5 * * * *') from cron.job where jobname='ootd-catalog-v2-refresh' and schedule='* * * * *';
select cron.alter_job(jobid,schedule:='3-59/5 * * * *') from cron.job where jobname='ootd-instagram-editorial' and schedule='* * * * *';
select cron.schedule('ootd-dormant-media-retention','42 20 * * *','select ootd_private.prune_dormant_media_jobs()') where not exists(select 1 from cron.job where jobname='ootd-dormant-media-retention');
select ootd_private.prune_dormant_media_jobs();
-- Keep the existing total request ceiling and isolate Studio, Journal, and background content.
alter table public.ootd_ai_global_budget add column if not exists studio_count integer not null default 0,
 add column if not exists journal_count integer not null default 0,
 add column if not exists automation_count integer not null default 0,
 add column if not exists automation_minute_count integer not null default 0;
-- Conservatively account for all previous calls in the background allocation on migration day.
update public.ootd_ai_global_budget set automation_count=daily_count,automation_minute_count=minute_count;
create or replace function public.ootd_groq_take(scope text)
returns boolean language plpgsql set search_path to '' as $$
declare today date:=(now() at time zone 'America/Los_Angeles')::date; minute_bucket timestamptz:=date_trunc('minute',now());
begin
 if scope is null or scope not in ('studio','journal','automation') then return false;end if;
 update public.ootd_ai_global_budget b set
 day=today,daily_count=case when b.day=today then b.daily_count+1 else 1 end,
 studio_count=(case when b.day=today then b.studio_count else 0 end)+case when scope='studio' then 1 else 0 end,
 journal_count=(case when b.day=today then b.journal_count else 0 end)+case when scope='journal' then 1 else 0 end,
 automation_count=(case when b.day=today then b.automation_count else 0 end)+case when scope='automation' then 1 else 0 end,
 minute_start=minute_bucket,minute_count=case when b.minute_start=minute_bucket then b.minute_count+1 else 1 end,
 automation_minute_count=(case when b.minute_start=minute_bucket then b.automation_minute_count else 0 end)+case when scope<>'studio' then 1 else 0 end
 where b.id and (b.day<>today or (b.daily_count<100 and case scope when 'studio' then b.studio_count<40 when 'journal' then b.journal_count<20 else b.automation_count<40 end))
 and (b.minute_start<>minute_bucket or (b.minute_count<5 and (scope='studio' or b.automation_minute_count<3))) and b.blocked_until<=now();
 return found;
end $$;
create or replace function public.ootd_groq_take() returns boolean language sql set search_path to '' as $$select public.ootd_groq_take('automation')$$;
revoke all on function public.ootd_groq_take(text) from public,anon,authenticated;
grant execute on function public.ootd_groq_take(text) to service_role;
-- Prevent optional image previews when Storage approaches the existing 850 MB processing ceiling.
create or replace function ootd_private.free_lookbook_storage_guard() returns trigger language plpgsql set search_path to '' as $$
declare used bigint;
begin
 select coalesce(sum(case when metadata->>'size'~'^[0-9]+$' then (metadata->>'size')::bigint else 0 end),0) into used from storage.objects;
 if used>=750000000 then raise exception 'optional_preview_storage_budget';end if;
 return new;
end $$;
revoke all on function ootd_private.free_lookbook_storage_guard() from public,anon,authenticated;
create trigger ootd_free_lookbook_storage_guard before insert on public.ootd_free_lookbook_jobs for each row execute function ootd_private.free_lookbook_storage_guard();
