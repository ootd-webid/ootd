# OOTD Social Intelligence — analytics contract

Outfit Of The Deen · Wear Your Values.

## P1-C unified dashboard

Use the existing Owner-only `ootd_social_intelligence_report` and selected date range (WIB, at most 90 days). Its private rollup combines publication receipts, native Meta and Threads measurement ledgers and website referral aggregates. Do not add duplicate collectors, request provider data when opening the overview, or expose raw ledgers to browsers. Keep detailed Meta diagnostics and existing experiment reports available. The website source filter does not filter the native social report; the trend platform selector only controls the chart.

Native metrics cover confirmed publications with matching provider receipt IDs in the selected scheduled date range. Every metric has a measured-post count and eligible-post denominator. A real zero is 0; no numeric measurement is null, displayed as —. Latest observations are cumulative, possibly partial or stale, and of different post ages. Day-one sample counts are shown separately; existing comparisons require the documented age window and minimum sample size. Never compare Threads native views with website views or treat website referral clicks as sales. Do not fabricate Facebook/Instagram reach, impressions, watch time or demographics when unavailable. Daily trends count recorded publishing activity by scheduled WIB day, and referral traffic by recorded WIB day. No direct affiliate click attribution or sales attribution is implied.

The panel uses the shared Studio palette and compact responsive cards; existing detailed tables remain accessible via disclosure controls. All recommendations remain advisory; do not change schedules, posting modes, credentials, business verification or automation activation from analytics.

Deploy the checked-in SQL migration only after isolated authorization, rollup and browser tests pass. Verify live report data and security after migration, and confirm the production Studio separately.
