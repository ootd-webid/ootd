-- CI fixture only: mirror the scoped counters from 20261212100317.
ALTER TABLE public.ootd_ai_global_budget ADD COLUMN IF NOT EXISTS studio_count integer NOT NULL DEFAULT 0,
 ADD COLUMN IF NOT EXISTS journal_count integer NOT NULL DEFAULT 0,
 ADD COLUMN IF NOT EXISTS automation_count integer NOT NULL DEFAULT 0,
 ADD COLUMN IF NOT EXISTS automation_minute_count integer NOT NULL DEFAULT 0;
