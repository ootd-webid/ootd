# P0 — independent media: Story source-copy path

## Implemented in this increment
- After the scheduled Meta publisher has confirmed a successful post and attempted the existing comments, the Edge Function may copy the already-rendered MP4 Reel or JPEG editorial photo directly between private Supabase Storage buckets. It does not create artwork, add text, re-encode, or send another Meta request. The existing Story scheduler still performs publishing and receipt reconciliation.
- Only existing Story jobs in rendering state are eligible. The exact published draft revision and platform must match. The source is constrained to the existing rendition/editorial path, MIME and 12 MiB video / 2 MiB photo bounds. A compare-and-set lease prevents the legacy worker and Edge worker from claiming the same attempt. The existing render_allowed and render_finish RPCs enforce current source and state. Assets are not deleted on ambiguous results.
- Existing GitHub worker remains as recovery for expired leases; no database schema, schedule, bucket visibility, API token, billing, UI or product upload changes. Text-only stories are not rendered by this path. Native sharing of text posts is not assumed.

## Verification and deployment
- Run npm run typecheck:production, npm test, and the existing CI Deno check graph for ootd-social. Review the tests/story-copy.test.ts cases for lease races, invalid source, stale revision, oversized media and ambiguous finish.
- Before production deployment, verify the installed Storage SDK cross-bucket copy and object metadata behavior using a private fixture and cleanup. Verify the existing source-current RPC and lease guards against a synthetic concurrent claim. Do not trigger real Meta sends just to test.
- After deployment, confirm the next already-scheduled eligible post produces a ready/published Story receipt, no duplicate publication, no new text or watermark. Existing receipt/state checks remain mandatory.
- A missed or failed copy before the job is ready can still need legacy recovery. This increment does not replace FFmpeg conversion, Journal audio preparation, text-only Story handling or Drive archive conversion. Existing upload compression and rendition cache remain unchanged; full P0 requires further validation/fallback work. No paid service enabled.
