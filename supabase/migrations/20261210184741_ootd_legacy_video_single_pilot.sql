-- At most one active pilot until explicit reconciliation.
create unique index legacy_video_single_active_pilot on ootd_private.legacy_video_switch_journal((true)) where state='promoted';
