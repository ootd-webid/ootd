-- One aggregate snapshot, no tokens, product identifiers or object names.
create table if not exists ootd_private.system_pulse (
 singleton boolean primary key default true check(singleton),
 payload jsonb not null
);
alter table ootd_private.system_pulse enable row level security;
revoke all on ootd_private.system_pulse from public,anon,authenticated;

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

create or replace function public.ootd_studio_system_pulse()
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or public.ootd_team_owner() is distinct from true then
  raise exception 'owner_required' using errcode='42501';
 end if;
 return (select payload from ootd_private.system_pulse where singleton);
end;
$$;
revoke all on function public.ootd_studio_system_pulse() from public,anon;
grant execute on function public.ootd_studio_system_pulse() to authenticated;
select ootd_private.refresh_system_pulse();
select cron.schedule('ootd-system-pulse','4,19,34,49 * * * *','select ootd_private.refresh_system_pulse()');

-- Reschedule only known transient preparation failures in the existing minute queue.
-- Do not change the three-attempt cap, extend the publishing window or replay sends.
CREATE OR REPLACE FUNCTION public.ootd_social_publish_finish(run_ticket uuid, outcome text, meta_id text DEFAULT NULL::text, reason text DEFAULT NULL::text)
 RETURNS boolean
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare j public.ootd_social_publications%rowtype; final_state text;
begin
 select * into j from public.ootd_social_publications where ticket=run_ticket for update;
 if not found then return false;end if;
 if reason is not null and reason!~'^[a-z0-9_]{1,80}$' then return false;end if;
 if meta_id is not null and meta_id!~'^[0-9_]{1,100}$' then return false;end if;
 if j.state='preparing' and outcome in ('retry','failed') then
  final_state:=case
   when (outcome='retry' or reason in ('instagram_processing','social_rendition_pending','editorial_media_pending'))
    and j.attempts<3 and j.remote_id is null and meta_id is null
    and now()+make_interval(mins=>greatest(1,j.attempts))<coalesce(j.recovery_slot,j.slot)+interval '15 minutes'
   then 'retry' else 'failed' end;
 elsif j.state in ('sending','uncertain','submitted') and outcome in ('published','submitted','uncertain','failed') then
  if j.state='uncertain' and outcome not in ('published','submitted') then return false;end if;
  if outcome in ('published','submitted') and coalesce(meta_id,j.remote_id) is null then return false;end if;
  final_state:=outcome;
 else return false;end if;
 update public.ootd_social_publications set state=final_state,remote_id=coalesce(meta_id,remote_id),error_code=reason,
  published_at=case when final_state='published' then coalesce(published_at,now()) else published_at end,
  next_attempt_at=now()+case when final_state='retry' then make_interval(mins=>greatest(1,j.attempts)) else interval '1 minute' end,
  dispatched_at=null,updated_at=now()
 where queue_id=j.queue_id;
 return true;
end $function$;
revoke all on function public.ootd_social_publish_finish(uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.ootd_social_publish_finish(uuid,text,text,text) to service_role;
