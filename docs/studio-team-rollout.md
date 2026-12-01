# Studio team rollout
Draft until migration, Edge Function deployment, Auth configuration and integration checks are verified. Never change affiliate_url or its query parameters; clipboard telemetry is not external clicks or conversions.
- Owner is bootstrapped by UUID from the existing verified administrator email. Team management requires MFA AAL2 and server validation.
- Invite creates a one-time activation link delivered privately by the Owner. Existing accounts are not silently promoted. Verify public signup disabled in Auth dashboard before rollout.
- RLS checks live account/session, contributor ownership, storage paths and owner-only settings. Existing author is derived from immutable create events, never guessed. Non-owner cannot hard-delete products. Historic names survive cleanup.
- Review the staged SQL and validate on a non-production database, then apply through tracked migrations. Deploy ootd-team and updated ootd-caption together with Studio. Verify actual Owner access (including existing MFA opt-out), regular admin and revoked access, activation, ownership, copy logs, public catalog, mobile and dark mode. Do not merge until these checks pass.
- Invitation links are credentials, do not log or share publicly. Owner must use authenticator for managing team. No affiliate redirect/UTM or shortlink.
