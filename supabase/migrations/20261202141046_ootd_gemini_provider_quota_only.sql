-- Provider quota is authoritative. Keep existing counters only as telemetry.
-- Keep the old RPC signatures so already-running Edge versions can finish safely.
create or replace function public.ootd_ai_take_global() returns boolean language plpgsql security invoker set search_path='' as $$
begin
 update public.ootd_ai_global_budget b set day=(now() at time zone 'America/Los_Angeles')::date,daily_count=case when b.day=(now() at time zone 'America/Los_Angeles')::date then b.daily_count+1 else 1 end,minute_start=date_trunc('minute',now()),minute_count=case when b.minute_start=date_trunc('minute',now()) then b.minute_count+1 else 1 end,blocked_until='-infinity' where b.id=true;
 return true;
end $$;
revoke all on function public.ootd_ai_take_global() from public,anon,authenticated;
grant execute on function public.ootd_ai_take_global() to service_role;
-- Deprecated per-account admission RPC: no additional request restriction.
create or replace function public.ootd_caption_take_quota(account_id uuid) returns boolean language sql security invoker set search_path='' as $$ select account_id is not null $$;
revoke all on function public.ootd_caption_take_quota(uuid) from public,anon,authenticated;
grant execute on function public.ootd_caption_take_quota(uuid) to service_role;
update public.ootd_ai_global_budget set blocked_until='-infinity' where id=true;
-- Cached successes and active duplicate-work lease stay; a failed result never imposes a retry cooldown.
create or replace function public.ootd_visual_claim(target text,claim_id uuid) returns boolean language plpgsql security invoker set search_path='' as $$
declare accepted boolean;
begin
 insert into public.ootd_visual_cache as c(fingerprint,state,attempt,retry_after)
 values(target,'checking',claim_id,now()+interval '5 minutes')
 on conflict(fingerprint) do update set state='checking',attempt=excluded.attempt,retry_after=excluded.retry_after,updated_at=now()
 where c.state='failed' or (c.state='checking' and c.retry_after<=now()) returning true into accepted;
 return coalesce(accepted,false);
end $$;
revoke all on function public.ootd_visual_claim(text,uuid) from public,anon,authenticated;
grant execute on function public.ootd_visual_claim(text,uuid) to service_role;
