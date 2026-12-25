-- Preserve the private, invoker-only helper and allow the existing service worker.
-- Migration version matches the recorded production migration.
grant execute on function ootd_private.story_asset_matches_source(public.ootd_story_jobs) to service_role;
