# Manual draft review
The editor checks caption, affiliate URL, current product link, media count/type/availability, schedule, archive state and Meta connection checked within 24 hours. These are preparation checks, not a guarantee that Meta will accept a post. Preview uses private signed media URLs; refresh media after expiry. No AI request or publishing call is made.

Overdue drafts can be skipped, archived without losing content, or rescheduled to a future matching calendar slot within 90 days. Rescheduling checks the product, media, cooldown, slot collision and revision under the scheduler advisory lock. The replacement retains caption, affiliate link, hashtags and media. The old slot remains a tombstone to prevent regeneration. Archives retain media reservation and can be inspected with Show archive on the selected date.

Migration: 20261202172011_ootd_draft_readiness_lifecycle. New RPC is service-role only, behind the existing Owner authentication in ootd-social. PostgreSQL rollback tests cover archive preservation, stale versions, invalid times, replacement content and access grants.
