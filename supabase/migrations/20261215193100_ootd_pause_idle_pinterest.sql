-- The owner switch already controls publication. Keep the existing job and its schedule.
-- A busy queue retains the original reconciliation tick until drained.
create or replace function ootd_private.sync_pinterest_schedule()
returns void language plpgsql set search_path='' as $$
declare jid bigint; wanted boolean;
begin
 select publishing_enabled into wanted from public.ootd_pinterest_connection where id;
 if wanted is null then return; end if;
 if not wanted and exists(select from public.ootd_pinterest_jobs where state in ('queued','sending')) then return;end if;
 select jobid into jid from cron.job where jobname='ootd-pinterest-publish'
  and username=current_user and command='select ootd_private.pinterest_publish_tick()' and active is distinct from wanted;
 if jid is not null then perform cron.alter_job(jid,active=>wanted);end if;
end $$;
revoke all on function ootd_private.sync_pinterest_schedule() from public,anon,authenticated,service_role;

create or replace function ootd_private.on_pinterest_toggle()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 perform ootd_private.sync_pinterest_schedule();
 return null;
end $$;
revoke all on function ootd_private.on_pinterest_toggle() from public,anon,authenticated,service_role;
drop trigger if exists ootd_sync_pinterest_schedule on public.ootd_pinterest_connection;
create trigger ootd_sync_pinterest_schedule after update of publishing_enabled on public.ootd_pinterest_connection
 for each row when (new.publishing_enabled is distinct from old.publishing_enabled)
 execute function ootd_private.on_pinterest_toggle();

-- Do not activate a previously paused integration during rollout.
do $$ begin
 if exists(select from public.ootd_pinterest_connection where id and not publishing_enabled) then
  perform ootd_private.sync_pinterest_schedule();
 end if;
end $$;
