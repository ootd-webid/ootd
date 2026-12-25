# OOTD Social Intelligence — analytics contract

Outfit Of The Deen · Wear Your Values.

## P1-C unified dashboard

Use the existing Owner-only `ootd_social_intelligence_report` and selected date range (WIB, at most 90 days). Its private rollup combines publication receipts, native Meta and Threads measurement ledgers and website referral aggregates. Do not add duplicate collectors, request provider data when opening the overview, or expose raw ledgers to browsers. Keep detailed Meta diagnostics and existing experiment reports available. The website source filter does not filter the native social report; the trend platform selector only controls the chart.

Native metrics cover confirmed publications with matching provider receipt IDs in the selected scheduled date range. Every metric has a measured-post count and eligible-post denominator. A real zero is 0; no numeric measurement is null, displayed as —. Latest observations are cumulative, possibly partial or stale, and of different post ages. Day-one sample counts are shown separately; existing comparisons require the documented age window and minimum sample size. Never compare Threads native views with website views or treat website referral clicks as sales. Do not fabricate Facebook/Instagram reach, impressions, watch time or demographics when unavailable. Daily trends count recorded publishing activity by scheduled WIB day, and referral traffic by recorded WIB day. No direct affiliate click attribution or sales attribution is implied.

The panel uses the shared Studio palette and compact responsive cards; existing detailed tables remain accessible via disclosure controls. All recommendations remain advisory; do not change schedules, posting modes, credentials, business verification or automation activation from analytics.

Deploy the checked-in SQL migration only after isolated authorization, rollup and browser tests pass. Verify live report data and security after migration, and confirm the production Studio separately.

## P2-A content intelligence advisory

Use existing age-matched Meta history groups only (24–28 hours, complete reactions and comments, minimum five posts per group). Compare hours within one platform and format, or formats within one platform and hour; do not rank across platforms. Require two distinct groups with a unique leading mean. Show the comparison, sample sizes and experimental framing; no causal or statistically significant claim. Existing Threads and website product candidates remain separate. No hashtag-level attribution is available.

Delivery alerts compare the last two complete seven-day WIB windows within the selected range, excluding the current day. Require all 14 daily records and at least five terminal recorded outcomes in each window, and a drop of at least 10 percentage points in successful delivery. This measures publishing reliability, not audience engagement; missing or insufficient evidence produces no alert. No new provider calls, schema changes, schedule edits, or automatic publishing actions.

## P2-B product and hashtag intelligence

Use active products with valid nonnegative integer website event counts from the selected date range and source filter. Retain the existing experiment threshold of at least 20 detail views and 3 marketplace clicks, ranking by clicks. Separately flag at most five products with at least 50 views and at most 2 clicks for manual review, ranking by views. These thresholds are exploratory operational heuristics, not statistical tests. Clicks per 100 views is an event ratio, not unique conversion or sales. No schedule changes.

Show candidate-specific hashtag ideas using the existing local productKeywords helper, with primary type selected by its earliest occurrence in the title identity segment rather than dictionary order. Exclude styling references after explicit pairing phrases and generic trend terms from the identity/attribute tag bank. Preserve caption channel limits, disclosure and copy behavior. These are relevance suggestions, not measured hashtag effects. This changes local ready-copy generation; deployed Edge caption code requires separate verification. No new collector, schema, external requests, or provider permission.

## P2-C daily content briefing

Show one read-only recommended action per platform based on the selected report: reconcile uncertain publication receipts first (never resend automatically), then review measured delivery deterioration, then collect evidence if freshness or coverage is insufficient. Require at least five comparable publications and native and collector timestamps within 24 hours of the report timestamp before considering an experiment. For Threads, use existing 30-day first-day groups, at least five valid samples per group, two distinct groups and a unique higher mean; prefer style, then hour, then topic. Display both means and sample sizes. Meta format/hour experiments remain in the existing age-matched history; coverage alone never establishes a preferred format or time.

Show at most one product experiment and one catalog review based on P2-B thresholds and the selected website source. Product actions are independent of the social platform recommendations; no post attribution, conversion, hashtag effect or sales prediction. Hide the briefing when report loading fails. It reflects the selected reporting range, not a new schedule or a persistent task queue. No new RPC, schema, provider call, publishing action or permission.

## P3-A adaptive publishing preview

Owner may request a read-only preview in the existing publication settings, against the stored calendar for a selected date at least two WIB calendar days ahead. Fetch only the two existing owner analytics RPCs on explicit request, using the latest 30-day report; no polling, additional provider request, schema change, or calendar write. Require fresh (24h) collector and native evidence, at least five comparable publications, no uncertain receipts in the report or delivery deterioration alert, and same-platform same-format baseline and candidate hour groups with at least five samples each. Require a unique leading mean, at least 20% relative and one absolute interaction improvement over the baseline. These are exploratory thresholds, not a causal effect or statistical significance test.

Preview moves one slot only, preserving minutes, channel, format, product, other slots and weekly calendar. Reject collisions and invalid calendar results, combined platforms, auto formats and Stories. Display proposals independently; they are not a combined change plan. Do not automatically apply or persist a proposal. The owner may manually review the future date and queue, edit a single date-specific slot and use the existing explicit save. Threads scheduling remains separate; no token, schedule, publish mode, verification or existing draft changes from this feature.
