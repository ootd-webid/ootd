# P1 — reuse compatible media

The scheduled media worker can avoid a full H.264/AAC encode when a Reel MP4 already satisfies the conservative existing profile. It remuxes the two selected video/audio streams, removes container metadata and chapters, checks fast-start/no edit list and validates the resulting rendition using the existing output checks. Source and result are limited to 3 MiB for this fast path. Unknown, rotated, oversized, out-of-profile or failed remux inputs follow the existing full encoder; no validation is removed. Threads video and photos are unchanged. Existing DB source revision/cache identity, leases, upload and receipt protocol are unchanged.

The FFmpeg self-test now exercises the actual reuse path and rejects incompatible dimensions, pixel format, B-frames, rotation, excessive duration and size. Full CI is required before merge.

## Production audit (10 December 2026 WIB)
Read-only database snapshot: 94 queued media records are not referenced by the active source-revision schedule, while 13 ready renditions are currently required. Two other ready renditions are not currently required. The claim function already filters by current references, so old queued records must not be force-processed. 21 rendering Story records are scheduled for 11–13 December and are not overdue at audit time. 28 Drive queue entries are synced; the archive ledger lists 54 MP4 videos and no WebM. All 12 audio jobs are ready. One Story receipt is uncertain; leave reconciliation to the existing guarded process rather than blindly reposting.

Storage object metadata totals approximately 487.44 MiB; product videos account for 381.22 MiB, including 24 of 54 objects above the present 5 MiB derivative limit. These are candidates for a separately verified legacy migration, not permission to overwrite or delete any media. Do not remove originals without archive checksum and product/reference verification. Supabase dashboard/billing metrics may differ from this object metadata estimate.

No DB writes, scheduled slot changes, billing changes, or UI changes in this increment. Production deployment and measured encoding time savings must be verified after merge.
