# Meta publication diagnostics — 14 December 2026 WIB

The 12:00 WIB Instagram editorial photo failed after three pre-send attempts with meta_http_500_1. Original JPEG was present (56,012 bytes). No saved container, children, asset checkpoint, provider receipt, or public-send uncertainty. Later 15:00 and 17:00 Instagram posts succeeded. This supports a reversible preparation failure, not proof of the provider's underlying cause.

Production operator action: the exact failed row was scheduled once for 18:00 WIB on 14 December using the existing recovery_slot mechanism. Original slot, draft revision, content and error code retained. Guarded against stale revision, disabled publishing, missing media, nearby Instagram slots, existing recovery, existing receipt/checkpoint and ambiguous Story send. Attempt counter set from 3 to 2 to allow exactly one additional attempt under the existing three-attempt cap. No public API request was manually replayed. This is a one-off recovery, not a new automatic retry policy. Result must be verified by provider receipt; do not repeat an uncertain send.

Code: classify provider error metadata and preparation/send phase using safe structured logs; improve readable Studio failure guidance. No raw provider message, URL, token, media reference, or account identifier is logged. Existing retry timing and publication state machine are unchanged. Public send failures remain uncertain and cannot be automatically replayed.

Other production checks: 706,437,479 bytes used; 1 confirmed Story cleanup candidate (63,809 bytes), zero current social rendition cleanup candidates; legacy video stage admission still closed at 700 MB. Do not bypass storage limits or delete original media. Draft refresh: 26 applied, 7 queued, 7 failed; respect provider quota. Lookbook: 34/40 primary images approved; remaining six are not eligible for automatic acceptance without fidelity review. No paid provider requests, no forced image generation or quota bypass.

After merge, compare and deploy the two changed ootd-social Edge files, then verify active bundle. Verify recovered Instagram publication separately.
