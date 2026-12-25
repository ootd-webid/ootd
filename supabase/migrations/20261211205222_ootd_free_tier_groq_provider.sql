-- Preserve historical provider labels; permit Groq only for validated, newly generated drafts.
do $migration$
declare t text; c record; f record; n integer:=0; def text;
begin
 foreach t in array array['ootd_threads_queue','ootd_facebook_editorial_jobs','ootd_instagram_editorial_jobs','ootd_journal_jobs','ootd_scheduled_caption_jobs','ootd_draft_refresh_jobs','ootd_catalog_refresh_jobs'] loop
  select conname,pg_get_constraintdef(oid) as definition into strict c from pg_constraint where conrelid=to_regclass('public.'||t) and conname=t||'_provider_check';
  if strpos(c.definition,'''groq''')=0 then
   if strpos(c.definition,'''gemini''::text')=0 then raise exception 'Unexpected provider constraint %',t;end if;
   execute format('alter table public.%I drop constraint %I, add constraint %I %s',t,c.conname,c.conname,replace(c.definition,'''gemini''::text','''gemini''::text, ''groq''::text'));
  end if;
 end loop;
 for f in select p.oid,p.proname from pg_proc p join pg_namespace nsp on nsp.oid=p.pronamespace where nsp.nspname='public' and p.proname in ('ootd_catalog_refresh_finish','ootd_draft_refresh_finish','ootd_facebook_editorial_finish','ootd_instagram_editorial_finish','ootd_journal_finish','ootd_scheduled_caption_finish','ootd_threads_generation_finish') loop
  def:=pg_get_functiondef(f.oid);
  if strpos(def,'''openai'',''gemini''')=0 then raise exception 'Unexpected provider guard %',f.proname;end if;
  if strpos(def,'''openai'',''gemini'',''groq''')=0 then execute replace(def,'''openai'',''gemini''','''openai'',''gemini'',''groq''');end if;
  n:=n+1;
 end loop;
 if n<>7 then raise exception 'Expected seven finish functions, got %',n;end if;
end $migration$;
-- Shared atomic budget, fail closed. Groq also enforces its organization-wide token quotas.
create or replace function public.ootd_groq_take()
returns boolean language plpgsql set search_path to '' as $function$
declare today date:=(now() at time zone 'America/Los_Angeles')::date; minute_bucket timestamptz:=date_trunc('minute',now());
begin
 update public.ootd_ai_global_budget b
 set day=today,daily_count=case when b.day=today then b.daily_count+1 else 1 end,
 minute_start=minute_bucket,minute_count=case when b.minute_start=minute_bucket then b.minute_count+1 else 1 end
 where b.id=true and (b.day<>today or b.daily_count<100) and (b.minute_start<>minute_bucket or b.minute_count<5) and b.blocked_until<=now();
 return found;
end $function$;
revoke all on function public.ootd_groq_take() from public,anon,authenticated;
grant execute on function public.ootd_groq_take() to service_role;
update public.ootd_cover_settings set enabled=false,enabled_since=null,recovery_enabled=false,updated_at=clock_timestamp() where id and (enabled or recovery_enabled);
