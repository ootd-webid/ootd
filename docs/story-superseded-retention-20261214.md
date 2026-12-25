# Superseded Story media retention — 14 December 2026 WIB

Production read-only preflight at 18:15 WIB: 706,437,479 bytes total storage, including 123,209,518 bytes in Story media. The new strict selector identifies 17 superseded objects totalling 14,347,009 bytes. Potential remaining usage: 692,090,470 bytes (excluding other concurrent changes). This is an estimate, not a deletion receipt.

Only Story derivatives older than 48 hours qualify when both the Story and its parent publication have valid aged published receipts, the same revision, a different canonical current Story path, no live render lease, no direct Story reference and no linked or active draft refresh. The new selector is service-only. The Edge worker repeats the database eligibility check and checks all direct references before deleting via the supported Storage API. Batch limit remains 100 total. The existing older retention policy remains unchanged. Never remove original media, unresolved publications, active draft assets, or existing legacy-video rollback files.

Deploy only after CI succeeds: apply the SQL migration first, verify permissions and candidate counts, then deploy the matching media Edge bundle. Verify actual cleanup through the authenticated Story artwork workflow and measure storage again. The legacy-video 700 MB admission gate stays unchanged. Its existing staged pair must be validated before any further replacement.

Other outstanding operational items: 26 of 40 draft refreshes applied, seven queued and seven failed; respect provider quota. 34 of 40 active products have a primary Lookbook; six are in visual review. No additional paid API requests or forced approvals.
