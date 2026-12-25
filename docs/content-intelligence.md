# Unified Content Intelligence Engine

P1 foundation — one planned editorial intent per scheduled surface and slot. A plan is not proof of publication or the final generated content.

## Strategy
- Targets (TOFU/MOFU/BOFU): Threads 50/30/20, Instagram 40/35/25, Facebook 25/40/35, Journal 60/40/0. Targets are best effort within the existing commercial/editorial slots; changing the calendar is a separate owner decision. Plans use a rolling history and three-day forward buffer, with at most two consecutive planned BOFU slots even when planning out of order.
- Existing product slots only use MOFU/BOFU. Noncommercial slots only use TOFU/MOFU and never gain a link. Threads commercial style aligns with the chosen stage without changing the selected media. Journal remains editorial, with existing catalog reference rules.
- Persist stage, angle, topic before generation; retries reuse the same plan. Shared evergreen bank rotates angles across channels. Existing seasonal context remains in force. History checks combine recent cross-channel captions; similarity is lexical, not an embedding model.
- Scheduled Threads, Facebook/Instagram editorial and Journal AI prompts use the same validated stage instructions. Manual AI caption prompts use a compatible stage default, not an invented publication slot. New product scheduler fallbacks use the planned stage; explicitly stored captions are retained. Local Copas instant alternatives and product metadata retain their existing implementation for now.
- No modification to queued captions, ready media, Stories, publication receipts, external links or posting times. Existing drafts and historical content are not retroactively classified.
- Plan table and helper are internal only, service-role access. No new public endpoint or contributor permission.
- Deployment: merge after CI, install migration and deploy ootd-caption with new content-intelligence module. Check fresh generation claims and stage mix without replaying existing tickets or publishing tests. P0 real publication verification remains a gate before broader rollout.

## Remaining P1 scope
Provider-backed generation of scheduled commercial captions (with revision/lease-safe fallback), dynamic topic expansion, safe regeneration of existing drafts after P0 real publication checks, full shared Copas/catalog generator integration and actual funnel outcome analytics. Ratio controls belong to P2. Shopee Video remains manual Copas; no automatic publishing assumption.


## Scheduled commercial generation

New commercial slots without an explicitly stored caption get an AI preparation job only when more than two hours remain before publication. The existing fallback caption stays valid. The existing draft scheduler dispatches at most one job at a time; each job has a one-use ticket and at most two attempts. Generation uses the shared planned stage, topic, catalog facts, recent history, validated hashtags and seasonal context. The worker can only update the caption of the exact unpublished draft revision when product version and affiliate link still match and neither publication nor Story preparation exists. A two-hour cutoff preserves the fallback and allows Story preparation to proceed. No public send occurs in the generator. Explicitly stored captions and previously queued drafts remain unchanged.

Deploy the updated ootd-caption (including content-intelligence.ts) before activating the new migrations in order, only after CI and P0 real publication validation. Existing Story worker and publication contracts remain unchanged. Actual scheduled AI results must be inspected separately. Regeneration of previously queued drafts, dynamic topic expansion and shared instant Copas/catalog integration remain P1 work.


## Shared catalog and Copas policy
- The instant local Copas pack remains precomputed; opening the dialog, switching tabs and clicking copy never waits for a provider. Facebook/Instagram variants alternate compatible MOFU and BOFU intents; Shopee/TikTok remain BOFU. Manual AI refill reuses the same stage policy and existing provider routing, but does not create a fictitious scheduled slot.
- Common identity cleanup removes promotional padding for display/import fallback while preserving original stored products. The title validator, description drafts and commercial AI captions share additional conservative material/feature checks. These are lexical guardrails, not proof of all factual assertions. Admin review is still required for catalog edits. Import uses the existing OpenAI/Gemini router rather than requiring Gemini alone.
- The existing topic bank now combines each evergreen angle with a context selected from currently visible, active catalog categories. The category context is persisted on new noncommercial plans and reused during retries. Commercial prompts use the actual selected product category. All context keys are allowlisted; no arbitrary model-generated instructions enter the planner. This is catalog-adaptive rotation, not unrestricted AI topic generation.
- No old draft or product is overwritten by this migration. Actual P1 deployment requires the preceding P0 receipt checks and migrations in order; existing draft regeneration remains separate work with revision, media, audio and publication gates.


## Existing-draft refresh
- Explicit one-time service-role enqueue only after P0 real publication verification and the preceding P1 migrations/worker deployment. It snapshots eligible future automated drafts in the next 72 hours with at least six hours of preparation time, excluding manual edits, historical sends and Threads provider checkpoints.
- Reuse the same commercial, Threads, editorial and Journal AI generators. Results are first stored in a private candidate ledger, with one-use tickets, two attempts and a source fingerprint; the current publication content is not removed while generating.
- A validated commercial or Threads candidate may replace the exact still-unpublished snapshot. A ready commercial video Story can retain its original video and disclosure artwork only after an atomic revision rebind and current-source validation. An in-progress Story remains untouched. Product facts, media, affiliate URL, schedule and source identity are preserved.
- Editorial image/text Stories and Journal narration are content-derived. Their candidates are installed only by the subsequent staged media/audio migration, with exact revision and readiness verification before swapping them. The original content and its media remain available for publication. Candidate status is not equivalent to applied status.
- Never replay an ambiguous or historical send. No provider publish endpoint is called by the refresh worker. Do not run the batch in production before CI and P0 validation.


## Staged media and audio replacement
- Existing main-branch OIDC media workflow processes normal renditions first, then at most four candidate editorial artworks and one candidate narration per run. No new AI image provider or duplicated TTS service; reuse the current editorial design, Story rendering and speech/MP3 pipeline.
- Prepare separate private, lease-bound JPEGs for the new caption (1080×1350 feed art plus 1080×1920 Story, or text-only Story) and private MP3 for the new article. Receipt requires every applicable object to exist. Never overwrite the canonical old asset or attach future-revision narration to the live article during preparation.
- In one transaction, recheck the source snapshot and publication/provider locks, replace editorial caption and media paths, then update the existing unpublished Story revision and its asset. Canonical original JPEG names remain accepted; replacement paths are bound to the applied candidate and current caption. Publication, Studio preview, Story and operational readiness use the actual media path.
- For Journal, retain the article ID, slug, products and slot; update title/body/excerpt/topic, attach the already-ready candidate MP3 to the new narration revision and advance the existing schedule receipt in one transaction. Draft audio is not publicly served. Prior assets are retained.
- Candidate generation/media failures, stale source, missing asset, active render or provider lease must not overwrite original content. Use a six-hour preparation cutoff and two-attempt candidate media budget. This does not guarantee every existing draft is eligible or refreshed before its deadline.
- Deployment order: deploy updated caption and social/media functions with compatible old-path behavior, apply P1 migrations in order, verify real P0 scheduled receipts before enabling the refresh batch, then verify individual applied results. Do not use candidate readiness alone as evidence of a successful publication.
