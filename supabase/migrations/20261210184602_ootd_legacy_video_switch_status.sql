-- Read the single active pilot journal for a manual rollback. No public access.
create or replace function public.ootd_legacy_video_switch_status()
returns jsonb language sql stable security invoker set search_path to '' as $$
 select case when count(*)=1 then (jsonb_agg(to_jsonb(j))->0) else null end
 from ootd_private.legacy_video_switch_journal j where j.state='promoted'
$$;
revoke all on function public.ootd_legacy_video_switch_status() from public,anon,authenticated;
grant execute on function public.ootd_legacy_video_switch_status() to service_role;
