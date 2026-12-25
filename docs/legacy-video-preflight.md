# P1 — legacy product-video storage preflight

Run [legacy-video-preflight.sql](legacy-video-preflight.sql) through an authorized database operator. It is read-only, returns aggregate counts only, and is not a migration. It separates large existing derivatives from active or retained social references, unfinished Story receipts, active conversion/Drive leases and unconfirmed original archives.

## Verified snapshot (10 December 2026 WIB)

| Classification | Videos | Current MiB | Illustrative net reduction at 5 MiB each |
|---|---:|---:|---:|
| Remote original verification candidates | 15 | 208.08 | 133.08 |
| Retained schedule | 8 | 113.93 | 73.93 |
| Original ledger unconfirmed | 1 | 10.67 | 5.67 |

The ledger lists 23 original MP4 masters and one best-available MP4 for these 24 assets. The preflight does not contact Drive, so original identity/checksum is not proven remotely today. Retained references include recent/uncertain receipts and not only future slots. Do not force conversion or reset claims.

## Required safeguards before a write-capable migration
1. Recheck the current source object ID, version, owner path, product revision, retained refs, and leases. Reject changes after selection.
2. Confirm the original on Drive by remote appProperties identity, not-trashed state, MP4 MIME, byte count and SHA-256 against its ledger. A best-available file is not proof of an original.
3. Encode to a distinct temporary candidate; validate video/audio/duration and size (<=5 MiB), preserve original aspect ratio and audio. Do not replace an MP4 with WebM under an MP4 path.
4. Design a versioned commit/rollback protocol that preserves the master identity and old media until all references and receipts are reconciled. A normal Studio replacement creates a new asset identity and is not a safe substitute for this migration.
5. Start with one eligible asset, verify real playback and archive retrieval, then expand in bounded batches. Stop on any discrepancy. Re-run preflight after each batch.

No new schedule, billing, database schema, automatic deletion or production mutation is introduced by this preflight. The estimated reduction is conditional on successfully creating conforming derivatives and retiring the superseded objects; temporary storage can increase during migration.
