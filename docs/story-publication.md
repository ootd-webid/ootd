# Story publication

Instagram editorial photos and disclosed product Reel previews use the independent Story ledger and private derived assets. Facebook editorial photos and disclosed Reel previews reuse that renderer and ledger but have a separate opt-in control. This creates a new Story, not a native reshare sticker. Facebook text-only editorials are rendered as branded 9:16 JPEGs using the exact stored narrative, without a new AI generation. The renderer uses literal text and bounded layout; unsupported or overflowing captions defer safely.

- The Facebook capability check returned HTTP 200 for the Story listing and the required Page scopes on 2026-12-09; read access does not establish publish success. Keep Facebook control disabled until the migration and worker are deployed and CI passes. The existing Instagram control is independent.
- Enable Facebook only for future slots by setting facebook_enabled=true and facebook_enabled_since=now() on the private story control. No historical backfill.
- Reuse the original editorial image (pad to 1080×1920), render the exact text-only editorial as a branded JPEG, or use a separate 9:16 disclosed product video (up to 59 seconds). Do not reuse a previously published Meta media ID.
- Require an exact confirmed parent publication with matching draft revision, slot, media and current product affiliate link before sending a Story.
- Facebook photo: stage unpublished photo, then photo_stories. Facebook video: start/upload/status/finish via video_stories. Persist pre-send media checkpoint; preserve any accepted provider post ID.
- Require the exact post ID with PUBLISHED status in the Page Story list before recording a confirmed Facebook Story. Missing confirmation remains uncertain; never retry public sends automatically.
- Instagram continues its own container and publish flow. Failures in Story processing never replay the parent post.
- The existing trusted workflow prepares derived media. Retention cleanup remains independent of originals.
- Comment pinning and native clickable reshares are not implemented; no verified public API for these.
- Sources: https://developers.facebook.com/docs/graph-api/reference/page/photos/ ; https://www.ayrshare.com/blog/how-to-publish-stories-with-the-facebook-stories-api/ ; https://www.postman.com/meta/instagram/collection/6yqw8pt/instagram-api .
