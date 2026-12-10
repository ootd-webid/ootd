# P1 — isolate media processing lanes

## Scope
Four jobs within the existing trusted, main-only media workflow: media renditions/editorial, Journal narration, Drive archive MP4, and original Story media. Matrix fail-fast is disabled so a failure or timeout in one lane cannot cancel another. Existing workflow-level concurrency, 15-minute schedule, private buckets, OIDC issuer/audience/ref checks and database claim protocols are unchanged. Public GitHub hosted runners only.

The social worker prioritizes rendition creation and executes independent stages even after a failed stage. Both initial and replacement Journal narration remain in the dedicated Journal lane. Deferred job counts now result in a nonzero process exit after independent stages have run. Story cleanup failure does not prevent copying original media. No extra artwork is introduced. Existing upload/browser compression, rendition cache, MP4 archive checksum verification and audio output format are preserved. The default CLI still runs all social stages; production selects exactly one lane.

## Limits and rollout
- Four hosted jobs per scheduled run instead of one, using free standard public runners. This improves isolation but increases job startup overhead; no paid runner, plan or server provisioned.
- Lanes can finish in a different order: a newly generated asset may be picked up by Story on the following scheduled run. The existing DB lease/receipt guards remain authoritative. No claims or API permissions are widened.
- A job timeout still leaves unfinished work to the existing lease recovery. Failure status is intentional if any stage deferred work. Monitor the next runs for repeated permanent failures.
- Existing Story copy path does not support native sharing of text-only posts; do not fabricate overlay artwork. Existing source selection and native provider capability limits remain.
- Validate CI synthetic FFmpeg (WebM, MP4, audio), browser regression, security scan and lane orchestration before merge. Verify production job results, pending/failed queue counts and actual scheduled receipts separately; a green PR is not deployment evidence.
- This increment does not change browser upload limits, dedupe algorithm, storage limits or DB schema. Further performance and backlog work requires measured data; do not weaken validation or duplicate the existing scheduler.
