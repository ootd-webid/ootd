CREATE OR REPLACE FUNCTION public.ootd_drive_finish(provided uuid, target uuid, processed_revision bigint, complete boolean, problem text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
 update public.ootd_drive_queue set lease=null,lease_until=null,
 synced_revision=case when complete then greatest(synced_revision,processed_revision) else synced_revision end,
 last_synced_at=case when complete then now() else last_synced_at end,
 attempts=case when problem is null or revision<>processed_revision then 0 else attempts+1 end,
 last_error=case when revision<>processed_revision then null else left(problem,100) end,
 next_at=case when revision<>processed_revision then now() when problem is not null then now()+make_interval(mins=>least(60,2^(least(attempts,5)))::integer) when complete then now()+interval '6 hours' else now() end
 where product_id=target and lease=provided;
 update public.ootd_drive_dispatch set expires_at=now() where id and ticket=provided;
end $function$
;

