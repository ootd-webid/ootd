alter table public.ootd_journal_jobs drop constraint ootd_journal_jobs_attempts_check,
 add constraint ootd_journal_jobs_attempts_check check(attempts between 0 and 8);
CREATE OR REPLACE FUNCTION public.ootd_journal_claim(run_ticket uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare j public.ootd_journal_jobs%rowtype; products jsonb; recent jsonb;
begin
 update public.ootd_journal_jobs set claimed_at=now() where ticket=run_ticket and state='generating' and claimed_at is null and dispatched_at>now()-interval '3 minutes' and day>=(now() at time zone 'Asia/Jakarta')::date and exists(select 1 from public.ootd_journal_settings where id and enabled) returning * into j;
 if not found then return null;end if;
 select coalesce(jsonb_agg(to_jsonb(p)),'[]') into products from (select p.id,p.name,left(p.note,1600) as note,c.name as category from public.products p join public.categories c on c.id=p.category_id where p.status='active' and p.deleted_at is null and c.is_visible order by (select count(*) from public.ootd_journal_articles a where p.id=any(a.product_ids) and a.created_at>now()-interval '30 days'),p.id limit 20)p;
 select coalesce(jsonb_agg(to_jsonb(a)),'[]') into recent from (select title,excerpt,product_ids from public.ootd_journal_articles order by created_at desc limit 20)a;
 return jsonb_build_object('content_plan',ootd_private.plan_content('journal',j.slot,false),'slot',j.slot,'products',products,'recent',recent);
end $function$;
CREATE OR REPLACE FUNCTION public.ootd_journal_finish(run_ticket uuid, output jsonb, ai_provider text, reason text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare j public.ootd_journal_jobs%rowtype; ids uuid[]; aid uuid; rev bigint;
begin
 perform pg_advisory_xact_lock(704481124::bigint);
 select * into j from public.ootd_journal_jobs where ticket=run_ticket and state='generating' and claimed_at is not null for update;
 if not found then return false;end if;
 if output is null then update public.ootd_journal_jobs set ticket=null,state=case when attempts>=8 then 'failed' else 'generating' end,error_code=coalesce(reason,'generation_failed') where day=j.day;return true;end if;
 if ai_provider is distinct from 'gemini' or j.day<(now() at time zone 'Asia/Jakarta')::date or not exists(select 1 from public.ootd_journal_settings where id and enabled) then return false;end if;
 if jsonb_typeof(output->'product_ids')<>'array' then return false;end if;
 select array_agg(v::uuid) into ids from jsonb_array_elements_text(output->'product_ids') v;
 if coalesce(cardinality(ids),0) not between 1 and 5 or exists(select 1 from unnest(ids) x where not exists(select 1 from public.products p join public.categories c on c.id=p.category_id where p.id=x and p.status='active' and p.deleted_at is null and c.is_visible)) or length(output->>'body') not between 1200 and 10000 or length(output->>'excerpt') not between 20 and 320 or exists(select 1 from public.ootd_journal_articles a where lower(a.title)=lower(output->>'title') or a.slug=output->>'slug') then return false;end if;
 insert into public.ootd_journal_articles(slug,title,excerpt,body,topic,product_ids,status) values(output->>'slug',output->>'title',output->>'excerpt',output->>'body',output->>'topic',ids,'draft') returning id,revision into aid,rev;
 update public.ootd_journal_jobs set state='ready',article_id=aid,article_revision=rev,provider=ai_provider,error_code=null,ticket=null where day=j.day;
 return true;
end $function$;
CREATE OR REPLACE FUNCTION public.ootd_journal_tick()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare cfg public.ootd_journal_settings%rowtype; j public.ootd_journal_jobs%rowtype; today date:=(now() at time zone 'Asia/Jakarta')::date; d date; t uuid;
begin
 if not pg_try_advisory_xact_lock(704481124::bigint) then return;end if;
 select * into cfg from public.ootd_journal_settings where id;
 if not cfg.enabled then return;end if;
 -- Leave prior dates and deliberate cancellations alone. Only today's missed slot can catch up.
 update public.ootd_journal_jobs set state='failed',ticket=null,error_code=coalesce(error_code,'generation_expired')
 where state='generating' and (day<today or (attempts>=8 and dispatched_at<now()-interval '10 minutes'));
 update public.ootd_journal_jobs set state='cancelled',error_code='publication_window_expired'
 where state='ready' and day<today;
 if cfg.auto_publish then
  for j in select * from public.ootd_journal_jobs where day=today and state='ready' and slot<=now() for update skip locked loop
   -- Audio continues separately. The existing guard resets the override after this single write.
   update public.ootd_journal_articles a set status='published',
    publish_without_audio=not exists(select 1 from public.ootd_journal_audio_jobs n where n.article_id=a.id and n.article_revision=a.narration_revision and n.state='ready')
   where a.id=j.article_id and a.revision=j.article_revision and a.status='draft' and cardinality(a.product_ids)>0
    and exists(select 1 from public.products p join public.categories c on c.id=p.category_id where p.id=any(a.product_ids) and p.status='active' and p.deleted_at is null and c.is_visible);
   if found then update public.ootd_journal_jobs set state='published',error_code=null where day=j.day;
   else update public.ootd_journal_jobs set state='cancelled',error_code='draft_changed_or_products_unavailable' where day=j.day;end if;
  end loop;
 end if;
 for d in select today+i from generate_series(0,3) i loop
  insert into public.ootd_journal_jobs(day,slot) values(d,(d+cfg.publish_time) at time zone 'Asia/Jakarta') on conflict(day) do nothing;
 end loop;
 -- Space attempts over different quota days. Reserve the final attempts for publication day.
 select * into j from public.ootd_journal_jobs where state='generating' and article_id is null and day between today and today+3 and attempts<8
  and (dispatched_at is null or (dispatched_at<=now()-interval '10 minutes' and
   case attempts when 1 then true when 2 then dispatched_at<=now()-interval '1 hour'
    when 3 then slot<=now()+interval '24 hours' when 4 then slot<=now()+interval '6 hours'
    when 5 then slot<=now()+interval '1 hour' when 6 then slot<=now()+interval '10 minutes'
    else slot<=now()-interval '30 minutes' end))
  order by slot limit 1 for update skip locked;
 if not found then return;end if;
 t:=gen_random_uuid();update public.ootd_journal_jobs set ticket=t,claimed_at=null,dispatched_at=now(),attempts=attempts+1 where day=j.day;
 perform net.http_post(url:='https://iwpnvfoyjxhgaiegnaza.supabase.co/functions/v1/ootd-caption',headers:=jsonb_build_object('Content-Type','application/json','x-ootd-journal-ticket',t::text),body:='{}'::jsonb,timeout_milliseconds:=90000);
end $function$;
create or replace function public.ootd_journal_social_tick() returns void language plpgsql security definer set search_path='' as $$
declare local_time timestamp:=now() at time zone 'Asia/Jakarta'; j record; target_hour int:=extract(hour from now() at time zone 'Asia/Jakarta');
begin
 if not pg_try_advisory_xact_lock(704481198::bigint) then return;end if;
 update public.ootd_journal_social set state='uncertain',ticket=null
 where state='sending' and touched<now()-interval '4 minutes';
 update public.ootd_journal_social set state='failed',ticket=null
 where state in ('pending','preparing') and touched<now()-interval '3 minutes' and
 (attempts>=3 or day<local_time::date or local_time::time>=time '12:00');
 if target_hour<8 or target_hour>=12 then return;end if;
 if not exists(select 1 from public.ootd_journal_settings where enabled) then return;end if;
 insert into public.ootd_journal_social(day,channel,article_id)
 select q.day,c.channel,a.id from public.ootd_journal_jobs q
 join public.ootd_journal_articles a on a.id=q.article_id
 cross join (values ('threads',9),('facebook',8),('instagram_story',8)) c(channel,at_hour)
 where c.at_hour<=target_hour and q.day=local_time::date and q.state='published' and a.status='published'
 and a.published_at<=now() and length(trim(a.excerpt))>0 on conflict do nothing;
 for j in
  update public.ootd_journal_social s set ticket=gen_random_uuid(),attempts=attempts+1,touched=now(),state='pending'
  where day=local_time::date and (case when channel='threads' then 9 else 8 end)<=target_hour and state in ('pending','preparing') and attempts<3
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
select cron.schedule('ootd-journal-social','* 1-4 * * *','select public.ootd_journal_social_tick()');
select cron.schedule('ootd-journal-social-cleanup','10 5 * * *','select public.ootd_journal_social_tick()');
