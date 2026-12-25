-- Deploy ootd-social before enabling the daily Journal dispatch.
create table public.ootd_journal_social (
 day date not null,
 channel text not null check(channel in ('facebook','threads')),
 article_id uuid not null references public.ootd_journal_articles(id) on delete cascade,
 state text not null default 'pending' check(state in ('pending','preparing','sending','published','uncertain','failed')),
 ticket uuid unique, attempts int not null default 0, touched timestamptz not null default now(),
 remote_id text, primary key(day,channel), unique(article_id,channel)
);
alter table public.ootd_journal_social enable row level security;
revoke all on public.ootd_journal_social from public,anon,authenticated;
grant select,update on public.ootd_journal_social to service_role;

create function public.ootd_journal_social_tick() returns void language plpgsql security definer set search_path='' as $$
declare local_time timestamp:=now() at time zone 'Asia/Jakarta'; j record;
begin
 if not pg_try_advisory_xact_lock(704481198::bigint) then return;end if;
 update public.ootd_journal_social set state='uncertain',ticket=null
 where state='sending' and touched<now()-interval '4 minutes';
 update public.ootd_journal_social set state='failed',ticket=null
 where state in ('pending','preparing') and touched<now()-interval '3 minutes' and
 (attempts>=3 or day<local_time::date or local_time::time>=time '08:15');
 if local_time::time<time '08:00' or local_time::time>=time '08:15' then return;end if;
 if not exists(select 1 from public.ootd_journal_settings where enabled) then return;end if;
 insert into public.ootd_journal_social(day,channel,article_id)
 select q.day,c.channel,a.id from public.ootd_journal_jobs q
 join public.ootd_journal_articles a on a.id=q.article_id
 cross join (values ('threads'),('facebook')) c(channel)
 where q.day=local_time::date and q.state='published' and a.status='published'
 and a.published_at<=now() and length(trim(a.excerpt))>0 on conflict do nothing;
 for j in
  update public.ootd_journal_social s set ticket=gen_random_uuid(),attempts=attempts+1,touched=now(),state='pending'
  where day=local_time::date and state in ('pending','preparing') and attempts<3
  and (ticket is null or touched<now()-interval '3 minutes')
  and ((channel='threads' and exists(select 1 from public.ootd_threads_connection where enabled and state='valid' and expires_at>now()))
   or (channel='facebook' and exists(select 1 from public.ootd_social_settings where enabled)
   and exists(select 1 from public.ootd_facebook_editorial_settings where enabled)
   and exists(select 1 from public.ootd_social_connection where state='valid')))
  returning s.ticket
 loop
  perform net.http_post(url:='https://iwpnvfoyjxhgaiegnaza.supabase.co/functions/v1/ootd-social',
   headers:=jsonb_build_object('Content-Type','application/json','x-ootd-journal-social',j.ticket::text),
   body:='{}'::jsonb,timeout_milliseconds:=120000);
 end loop;
end $$;
revoke all on function public.ootd_journal_social_tick() from public,anon,authenticated;
select cron.schedule('ootd-journal-social','0-20 1 * * *','select public.ootd_journal_social_tick()');
