-- Requires 20261218081000_journal_social. Deploy the updated publisher before enabling Story dispatch.
alter table public.ootd_journal_social drop constraint ootd_journal_social_channel_check,
 add constraint ootd_journal_social_channel_check check(channel in ('facebook','threads','instagram_story'));

create or replace function public.ootd_journal_social_tick() returns void language plpgsql security definer set search_path='' as $$
declare local_time timestamp:=now() at time zone 'Asia/Jakarta'; j record; target_hour int:=extract(hour from now() at time zone 'Asia/Jakarta');
begin
 if not pg_try_advisory_xact_lock(704481198::bigint) then return;end if;
 update public.ootd_journal_social set state='uncertain',ticket=null
 where state='sending' and touched<now()-interval '4 minutes';
 update public.ootd_journal_social set state='failed',ticket=null
 where state in ('pending','preparing') and touched<now()-interval '3 minutes' and
 (attempts>=3 or day<local_time::date or local_time::time>=case when channel='threads' then time '09:15' else time '08:15' end);
 if target_hour not in (8,9) or extract(minute from local_time)>=15 then return;end if;
 if not exists(select 1 from public.ootd_journal_settings where enabled) then return;end if;
 insert into public.ootd_journal_social(day,channel,article_id)
 select q.day,c.channel,a.id from public.ootd_journal_jobs q
 join public.ootd_journal_articles a on a.id=q.article_id
 cross join (values ('threads',9),('facebook',8),('instagram_story',8)) c(channel,at_hour)
 where c.at_hour=target_hour and q.day=local_time::date and q.state='published' and a.status='published'
 and a.published_at<=now() and length(trim(a.excerpt))>0 on conflict do nothing;
 for j in
  update public.ootd_journal_social s set ticket=gen_random_uuid(),attempts=attempts+1,touched=now(),state='pending'
  where day=local_time::date and (case when channel='threads' then 9 else 8 end)=target_hour and state in ('pending','preparing') and attempts<3
  and (ticket is null or touched<now()-interval '3 minutes')
  and ((channel='threads' and exists(select 1 from public.ootd_threads_connection where enabled and state='valid' and expires_at>now()))
   or (channel='instagram_story' and exists(select 1 from public.ootd_story_control where enabled)
   and exists(select 1 from public.ootd_social_settings where enabled)
   and exists(select 1 from public.ootd_social_connection where state='valid'))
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
select cron.schedule('ootd-journal-social','0-20 1,2 * * *','select public.ootd_journal_social_tick()');
