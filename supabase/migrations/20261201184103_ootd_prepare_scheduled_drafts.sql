-- Drafts are materialized in advance, never published here.
-- Bound the rolling horizon to 24 hours and do not replay elapsed schedule slots.
create function ootd_private.social_prepare_window(start_local timestamp) returns void language plpgsql security invoker set search_path='' as $$
declare cfg public.ootd_social_settings%rowtype; planned timestamp;
begin
 if not pg_try_advisory_xact_lock(704481122::bigint) then return;end if;
 select * into cfg from public.ootd_social_settings where id=true;
 if not cfg.enabled then return;end if;
 for planned in
  select distinct d.day::date+(t.time)::time
  from generate_series(date_trunc('day',start_local),date_trunc('day',start_local+interval '24 hours'),interval '1 day') d(day)
  cross join lateral (
   select v as time from unnest(cfg.times) v where cfg.calendar is null and extract(isodow from d.day)::integer=any(cfg.days)
   union all
   select s.value->>'time' from jsonb_array_elements(coalesce(cfg.calendar->'dates'->to_char(d.day,'YYYY-MM-DD'),cfg.calendar->'weekly'->extract(isodow from d.day)::text,'[]'::jsonb)) s where cfg.calendar is not null
  ) t
  where t.time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' and d.day::date+t.time::time>=start_local and d.day::date+t.time::time<start_local+interval '24 hours'
  order by 1
 loop
  perform ootd_private.social_schedule_minute(planned);
 end loop;
end $$;
revoke all on function ootd_private.social_prepare_window(timestamp) from public,anon,authenticated,service_role;
-- Saving the configuration and preparing the next 24 hours is atomic.
-- Only unreviewed, future draft rows derived from a changed schedule are rebuilt.
-- Skipped and elapsed rows remain historical evidence; no published content exists in this queue.
create function ootd_private.social_refresh_calendar_drafts() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if (new.enabled,new.calendar,new.caption_mode,new.platforms,new.days,new.times) is distinct from (old.enabled,old.calendar,old.caption_mode,old.platforms,old.days,old.times) then
  perform pg_advisory_xact_lock(704481122::bigint);
  delete from public.ootd_social_queue where state='draft' and slot>date_trunc('minute',now());
  perform ootd_private.social_prepare_window(date_trunc('minute',now() at time zone 'Asia/Jakarta'));
 end if;
 return new;
end $$;
revoke all on function ootd_private.social_refresh_calendar_drafts() from public,anon,authenticated,service_role;
create trigger ootd_social_prepare_after_save after update of enabled,calendar,caption_mode,platforms,days,times on public.ootd_social_settings for each row execute function ootd_private.social_refresh_calendar_drafts();
create or replace function ootd_private.social_schedule_drafts() returns void language plpgsql security invoker set search_path='' as $$
declare local_slot timestamp:=date_trunc('minute',now() at time zone 'Asia/Jakarta');
begin
 if extract(minute from local_slot)::integer%15=0 then perform ootd_private.social_prepare_window(local_slot);
 else perform ootd_private.social_schedule_minute(local_slot);end if;
end $$;
-- A save or an explicit refresh can prepare missing drafts even if no setting changed.
-- Internal service-only RPC, never accepts a supplied time/date.
create function public.ootd_social_prepare_upcoming() returns void language sql security definer set search_path='' as $$
 select ootd_private.social_prepare_window(date_trunc('minute',now() at time zone 'Asia/Jakarta'))
$$;
revoke all on function public.ootd_social_prepare_upcoming() from public,anon,authenticated;
grant execute on function public.ootd_social_prepare_upcoming() to service_role;
select ootd_private.social_prepare_window(date_trunc('minute',now() at time zone 'Asia/Jakarta'));
