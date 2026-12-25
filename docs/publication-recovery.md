# Publication recovery
- The existing Meta publisher retries pre-send failures within its original window. Threads now caps preparation at three claims with 1/2 minute backoff and preserves video checkpoints.
- A public send is never replayed automatically. Every ten minutes the reconciliation worker observes recent uncertain rows using a separate short-lived, single-use lease, up to six observations per row version. No raw provider responses, credentials or signed URLs are exposed.
- A known Facebook video ID may close an uncertain receipt only after exact-ID provider confirmation of publication. Instagram/Threads container PUBLISHED is not the final post ID; keep the row uncertain and report the observation for owner review. FINISHED does not prove publication or authorize replay.
- Deploy exact merged migration and publisher together during a quiet window; verify actual cron, receipt checks, and no duplicates. Do not modify OAuth or regular publishing schedule.
