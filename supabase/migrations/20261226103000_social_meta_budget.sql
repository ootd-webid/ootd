-- One shared spend ceiling across both functions, including failed requests.
create table if not exists ootd_private.meta_text_daily (
 day date primary key, calls int not null check(calls between 1 and 30)
);
alter table ootd_private.meta_text_daily enable row level security;
revoke all on ootd_private.meta_text_daily from public, anon, authenticated;
create or replace function public.ootd_meta_text_take() returns boolean
language plpgsql security definer set search_path='' as $$
begin
 insert into ootd_private.meta_text_daily as d values ((now() at time zone 'Asia/Jakarta')::date,1)
 on conflict (day) do update set calls=d.calls+1 where d.calls<30;
 return found;
end $$;
revoke all on function public.ootd_meta_text_take() from public,anon,authenticated;
grant execute on function public.ootd_meta_text_take() to service_role;

do $migration$
declare r record;
begin
 for r in select conrelid::regclass as rel,conname,pg_get_constraintdef(oid) as def from pg_constraint
 where connamespace='public'::regnamespace and conname in (
 'ootd_facebook_editorial_jobs_provider_check','ootd_instagram_editorial_jobs_provider_check',
 'ootd_scheduled_caption_jobs_provider_check','ootd_draft_refresh_jobs_provider_check','ootd_threads_queue_provider_check')
 loop
  if position('''meta''' in r.def)=0 then
   execute format('alter table %s drop constraint %I, add constraint %I %s',r.rel,r.conname,r.conname,
    replace(r.def,'''groq''::text','''groq''::text, ''meta''::text'));
  end if;
 end loop;
 for r in select pg_get_functiondef(oid) as def from pg_proc where pronamespace='public'::regnamespace
 and proname in ('ootd_facebook_editorial_finish','ootd_instagram_editorial_finish','ootd_scheduled_caption_finish','ootd_draft_refresh_finish','ootd_threads_generation_finish')
 loop
  execute replace(r.def,$a$provider not in ('openai','gemini','groq'$a$,$b$provider not in ('openai','gemini','meta','groq'$b$);
 end loop;
end $migration$;
