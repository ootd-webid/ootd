-- Extend the existing owner-only snapshot. Confirmed publication, not an on-time SLA.
-- Count original due slots after a 15-minute grace period, excluding explicit cancellations.
create or replace function ootd_private.refresh_system_pulse()
returns void language sql set search_path='' as $$
with media as materialized (
 select slot, public.ootd_social_media_resolve(bucket,path,purpose) is not null ready
 from ootd_private.social_media_refs(false)
 where slot between now() and now()+interval '72 hours'
), deliveries as (
 select state,slot from public.ootd_social_publications
 union all select state,slot from public.ootd_threads_queue
 union all select state,slot from public.ootd_story_jobs
), mature_deliveries as (
 select state,slot from deliveries
 union all select state,slot from public.ootd_journal_jobs
 union all select state,slot from public.ootd_pinterest_jobs
), publication_slo as (
 select count(*) filter(where state='published') confirmed,
        count(*) filter(where state is distinct from 'cancelled') eligible,
        count(*) filter(where state='cancelled') cancelled
 from mature_deliveries
 where slot>=now()-interval '7 days' and slot<now()-interval '15 minutes'
), recent as materialized (
 select jobid,status,start_time from cron.job_run_details order by runid desc limit 1000
), expected(name,minutes) as (
 values ('ootd-social-publish',5),('ootd-threads',5),('ootd-story',5),
 ('ootd-drive-archive',10),('ootd-publication-recovery',25),('ootd-journal',5)
), retired as (
 select r.bytes, d.verified_at is not null verified
 from ootd_private.retired_social_files() r
 left join public.ootd_drive_objects d on d.archive_key='social:'||r.id::text
 and d.source_object_id=r.id and d.source_bucket=r.bucket_id and d.source_path=r.name
 and d.bytes=r.bytes and d.sha256~'^[a-f0-9]{64}$' and d.verified_at>=r.updated_at
 where r.bucket_id='ootd-social-media'
)
insert into ootd_private.system_pulse(singleton,payload)
select true,jsonb_build_object(
 'at',now(),
 'confirmed7',(select confirmed from publication_slo),
 'eligible7',(select eligible from publication_slo),
 'cancelled7',(select cancelled from publication_slo),
 'bytes',(select coalesce(sum((metadata->>'size')::bigint),0) from storage.objects where metadata->>'size' ~ '^[0-9]+$'),
 'total',(select count(*) from media),
 'ready',(select count(*) from media where ready),
 'urgent',(select count(*) from media where not ready and slot<=now()+interval '12 hours'),
 'failed',count(*) filter(where state='failed'),
 'unknown',count(*) filter(where state='uncertain'),
 'retrying',count(*) filter(where state='retry'),
 'waiting',(select count(*) from retired where not verified),
 'reclaimable',(select coalesce(sum(bytes),0) from retired where verified),
 'late',(select coalesce(jsonb_agg(e.name order by e.name),'[]'::jsonb) from expected e
   where not exists(select 1 from cron.job j join recent d using(jobid)
     where j.jobname=e.name and j.active and d.status='succeeded' and d.start_time>=now()-make_interval(mins=>e.minutes)))
) from deliveries where slot between now()-interval '72 hours' and now()
on conflict(singleton) do update set payload=excluded.payload;
$$;
revoke all on function ootd_private.refresh_system_pulse() from public,anon,authenticated;

select ootd_private.refresh_system_pulse();
