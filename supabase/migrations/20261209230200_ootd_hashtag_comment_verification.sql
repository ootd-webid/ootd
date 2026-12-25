-- Distinguish an accepted comment receipt from a read-back observation.
alter table public.ootd_social_publications
 add column comment_verification_code text check(comment_verification_code is null or comment_verification_code in ('verified','hidden','mismatch','unavailable')),
 add column comment_verified_at timestamptz;
-- Existing published receipts are intentionally retained, never automatically reposted.
