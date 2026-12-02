# Product synchronization
Owner-only Otomasi settings separate product synchronization, content schedules and history. Defaults: enabled, first check after 30 days from first publication, 30 days between successful checks, 02:00 WIB, automatic application of selected verified fields. The daily job processes up to three due products; other products wait for a later daily run. Unavailable data is retried on a later day. A successful retrieval without any usable selected field is treated as unavailable.

Settings have optimistic revisions. In-flight jobs are discarded when settings, product version or affiliate URL change. Disabled schedules cannot apply results. Review mode stores suggestions and does not change catalog data. Automatic mode only writes nonempty validated values; missing prices, sizes, colors and descriptions preserve their existing values. Affiliate URLs, slugs and manual reviews are preserved. Title updates also synchronize only automatic image alt text matching the previous title.

The scheduler checks the configured WIB minute; one ticket per local day prevents duplicate runs. Changing the time after a run has already been created takes effect on the following day. No changes to social content publishing or Meta credentials. Product history stores before/after values for 180 days, service role only. Basic summary history is exposed through the existing Owner-checked Edge endpoint. No public/authenticated direct access to configuration, logs or status RPC.

Migrations 20261202181744 and 20261202181831 are applied. Rollback fixtures verify 29/31-day eligibility, interval enforcement, verified versus unavailable data, review mode, disabled/stale settings and access grants. Browser regression verifies form save, tab navigation and mobile overflow.

Selected review fields are enforced by migration 20261202181950. Deployed runtimes: ootd-caption v23 and ootd-social v10.
