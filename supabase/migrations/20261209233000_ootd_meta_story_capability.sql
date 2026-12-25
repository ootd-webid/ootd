-- Keep provider observations private and scoped to the exact validated connection revision.
alter table public.ootd_social_health add column story_capability jsonb,
 add column story_capability_revision bigint,
 add column story_capability_checked_at timestamptz;
alter table public.ootd_social_health add constraint ootd_story_capability_shape check(
 (story_capability is null and story_capability_revision is null and story_capability_checked_at is null)
 or (provider='meta' and jsonb_typeof(story_capability)='object' and story_capability_revision is not null and story_capability_checked_at is not null));
