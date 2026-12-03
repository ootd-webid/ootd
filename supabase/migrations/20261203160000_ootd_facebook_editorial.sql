-- Facebook branding uses the existing durable publication ledger.
alter table public.ootd_social_queue add column editorial boolean not null default false;
alter table public.ootd_social_queue add constraint facebook_editorial_payload check(not editorial or (
 platform='facebook_text' and content_kind='text' and product_id is null and affiliate_url='' and cardinality(media_paths)=0 and cardinality(comment_hashtags)=0 and length(caption) between 60 and 600 and caption!~*'(https?://|www\.|#)'
));
create table public.ootd_facebook_editorial_settings(
 id boolean primary key default true check(id),enabled boolean not null default false,times text[] not null default array['12:00'],enabled_since timestamptz,revision bigint not null default 0
);
insert into public.ootd_facebook_editorial_settings(id) values(true);
create table public.ootd_facebook_editorial_jobs(
 slot timestamptz primary key,style text not null check(style in ('education','conversation','interaction','inspiration')),
 state text not null default 'generating' check(state in ('generating','ready','failed','cancelled')),
 attempts integer not null default 0 check(attempts between 0 and 2),ticket uuid unique,dispatched_at timestamptz,claimed_at timestamptz,
 queue_id uuid unique references public.ootd_social_queue(id) on delete set null,
 provider text check(provider in ('openai','gemini')),error_code text
);
alter table public.ootd_facebook_editorial_settings enable row level security;
alter table public.ootd_facebook_editorial_jobs enable row level security;
revoke all on public.ootd_facebook_editorial_settings,public.ootd_facebook_editorial_jobs from public,anon,authenticated;
grant select,update on public.ootd_facebook_editorial_settings to service_role;
grant select,insert,update on public.ootd_facebook_editorial_jobs to service_role;
create function public.ootd_facebook_editorial_save(active boolean,slots text[],expected bigint) returns boolean language plpgsql security invoker set search_path='' as $$
declare ordered text[];
begin
 if active is null or slots is null or cardinality(slots) not between 1 and 3 or exists(select 1 from unnest(slots) t where t is null or t!~'^([01][0-9]|2[0-3]):[0-5][0-9]$') or (select count(distinct t) from unnest(slots)t)<>cardinality(slots) then return false;end if;
 select array_agg(t order by t) into ordered from unnest(slots)t;
 perform pg_advisory_xact_lock(704481122::bigint);
 update public.ootd_facebook_editorial_settings set enabled=active,times=ordered,revision=revision+1,enabled_since=case when active then coalesce(enabled_since,now()) else null end where id and revision=expected;
 if not found then return false;end if;
 update public.ootd_facebook_editorial_jobs j set state='cancelled',error_code='strategy_changed' where j.state in ('generating','ready') and j.slot>now() and (not active or not(to_char(j.slot at time zone 'Asia/Jakarta','HH24:MI')=any(ordered))) and not exists(select 1 from public.ootd_social_publications p where p.queue_id=j.queue_id);
 return true;
end $$;
create function public.ootd_facebook_editorial_tick() returns void language plpgsql security definer set search_path='' as $$
declare cfg public.ootd_social_settings%rowtype; e public.ootd_facebook_editorial_settings%rowtype; j public.ootd_facebook_editorial_jobs%rowtype; p record; t uuid; local_now timestamp:=now() at time zone 'Asia/Jakarta';
begin
 if not pg_try_advisory_xact_lock(704481122::bigint) then return;end if;
 update public.ootd_facebook_editorial_jobs set state='failed',error_code='generation_window_expired' where state='generating' and (slot<=now() or (attempts>=2 and dispatched_at<now()-interval '5 minutes'));
 select * into cfg from public.ootd_social_settings where id;
 select * into e from public.ootd_facebook_editorial_settings where id;
 if not e.enabled or not cfg.enabled or not exists(select 1 from public.ootd_social_connection c where c.id and c.state='valid' and (c.expires_at is null or c.expires_at>now()) and (c.data_expires_at is null or c.data_expires_at>now())) then return;end if;
 for p in select (d.day::date+s.tm::time) as local_slot,s.i::int as idx from generate_series(date_trunc('day',local_now),date_trunc('day',local_now+interval '24 hours'),interval '1 day') d(day) cross join unnest(e.times) with ordinality s(tm,i) where d.day::date+s.tm::time>local_now+interval '2 minutes' and d.day::date+s.tm::time<=local_now+interval '24 hours' order by 1 loop
  if exists(select 1 from ootd_private.social_calendar_slots(cfg,p.local_slot) r where r->>'channel'='facebook') or exists(select 1 from public.ootd_social_queue q where q.platform like 'facebook_%' and q.slot=p.local_slot at time zone 'Asia/Jakarta') then continue;end if;
  insert into public.ootd_facebook_editorial_jobs(slot,style) values(p.local_slot at time zone 'Asia/Jakarta',(array['education','conversation','inspiration','interaction','education','inspiration','conversation'])[1+mod((p.local_slot::date-date '2026-01-01')*cardinality(e.times)+p.idx-1,7)]) on conflict(slot) do nothing;
 end loop;
 select * into j from public.ootd_facebook_editorial_jobs where state='generating' and attempts<2 and slot>now() and (dispatched_at is null or dispatched_at<now()-interval '5 minutes') order by slot limit 1 for update skip locked;
 if not found then return;end if;
 t:=gen_random_uuid();
 update public.ootd_facebook_editorial_jobs set ticket=t,dispatched_at=now(),claimed_at=null,attempts=attempts+1 where slot=j.slot;
 perform net.http_post(url:='https://iwpnvfoyjxhgaiegnaza.supabase.co/functions/v1/ootd-caption',headers:=jsonb_build_object('Content-Type','application/json','x-ootd-facebook-editorial-ticket',t::text),body:='{}'::jsonb,timeout_milliseconds:=90000);
end $$;
create function public.ootd_facebook_editorial_claim(run_ticket uuid) returns jsonb language plpgsql security invoker set search_path='' as $$
declare j public.ootd_facebook_editorial_jobs%rowtype; recent jsonb;
begin
 update public.ootd_facebook_editorial_jobs set claimed_at=now() where ticket=run_ticket and state='generating' and claimed_at is null and dispatched_at>now()-interval '3 minutes' and slot>now() and exists(select 1 from public.ootd_facebook_editorial_settings where id and enabled) returning * into j;
 if not found then return null;end if;
 select coalesce(jsonb_agg(c.caption),'[]'::jsonb) into recent from (select caption from (select caption,slot from public.ootd_social_queue where editorial and state='draft' union all select caption,slot from public.ootd_threads_queue where source='auto' and state in ('queued','published') and style in ('conversation','education','interaction')) b order by slot desc limit 15) c;
 return jsonb_build_object('style',j.style,'slot',j.slot,'recent',recent);
end $$;
create function public.ootd_facebook_editorial_finish(run_ticket uuid,body text,ai_provider text,reason text) returns boolean language plpgsql security invoker set search_path='' as $$
declare j public.ootd_facebook_editorial_jobs%rowtype; cfg public.ootd_social_settings%rowtype; qid uuid;
begin
 perform pg_advisory_xact_lock(704481122::bigint);
 select * into j from public.ootd_facebook_editorial_jobs where ticket=run_ticket and state='generating' and claimed_at is not null for update;
 if not found then return false;end if;
 if body is null then update public.ootd_facebook_editorial_jobs set state=case when attempts>=2 then 'failed' else 'generating' end,error_code=coalesce(reason,'generation_failed') where slot=j.slot;return true;end if;
 if ai_provider is null or ai_provider not in ('openai','gemini') or length(body) not between 60 and 600 or body~*'(https?://|www\.|#)' or j.slot<=now() or not exists(select 1 from public.ootd_facebook_editorial_settings e where e.id and e.enabled and to_char(j.slot at time zone 'Asia/Jakarta','HH24:MI')=any(e.times)) then return false;end if;
 select * into cfg from public.ootd_social_settings where id;
 if not cfg.enabled or exists(select 1 from ootd_private.social_calendar_slots(cfg,j.slot at time zone 'Asia/Jakarta') r where r->>'channel'='facebook') or exists(select 1 from public.ootd_social_queue q where q.platform like 'facebook_%' and q.slot=j.slot) then update public.ootd_facebook_editorial_jobs set state='cancelled',error_code='slot_conflict' where slot=j.slot;return false;end if;
 if exists(select 1 from public.ootd_social_queue q where q.editorial and lower(regexp_replace(q.caption,'[[:space:]]+',' ','g'))=lower(regexp_replace(body,'[[:space:]]+',' ','g'))) or exists(select 1 from public.ootd_threads_queue q where lower(regexp_replace(q.caption,'[[:space:]]+',' ','g'))=lower(regexp_replace(body,'[[:space:]]+',' ','g'))) then update public.ootd_facebook_editorial_jobs set state=case when attempts>=2 then 'failed' else 'generating' end,error_code='duplicate_caption' where slot=j.slot;return false;end if;
 insert into public.ootd_social_queue(platform,slot,product_name,caption,affiliate_url,content_kind,editorial,edited_at) values('facebook_text',j.slot,'Branding OOTD',body,'','text',true,now()) returning id into qid;
 update public.ootd_facebook_editorial_jobs set queue_id=qid,state='ready',provider=ai_provider,error_code=null,ticket=null where slot=j.slot;
 return true;
end $$;
create function public.ootd_facebook_editorial_status(day date) returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('settings',(select to_jsonb(s)-'id'-'enabled_since' from public.ootd_facebook_editorial_settings s where id),'queue',coalesce((select jsonb_agg(to_jsonb(r) order by r.slot) from (select j.slot,j.style,j.state,j.provider,j.error_code,q.caption,p.state as publication_state,p.remote_id,p.error_code as publication_error from public.ootd_facebook_editorial_jobs j left join public.ootd_social_queue q on q.id=j.queue_id left join public.ootd_social_publications p on p.queue_id=q.id where (j.slot at time zone 'Asia/Jakarta')::date=day)r),'[]'::jsonb))
$$;
-- Keep independent editorial drafts out of the commercial-calendar regeneration path.
create or replace function ootd_private.social_refresh_calendar_drafts() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if (new.enabled,new.calendar,new.caption_mode,new.platforms,new.days,new.times) is distinct from (old.enabled,old.calendar,old.caption_mode,old.platforms,old.days,old.times) then
  perform pg_advisory_xact_lock(704481122::bigint);
  delete from public.ootd_social_queue q where not q.editorial and state='draft' and slot>date_trunc('minute',now()) and (edited_at is null or not ootd_private.social_draft_matches(new,q));
  perform ootd_private.social_prepare_window(date_trunc('minute',now() at time zone 'Asia/Jakarta'));
 end if;
 return new;
end $$;
create or replace function ootd_private.social_publication_eligible(q public.ootd_social_queue) returns boolean
language plpgsql stable security definer set search_path='' as $$
declare cfg public.ootd_social_settings%rowtype; since timestamptz;
begin
 select enabled_since into since from public.ootd_social_publish_control where id;
 select * into cfg from public.ootd_social_settings where id;
 return coalesce(since is not null and cfg.enabled and q.slot>=since and q.slot<=now()
  and q.slot>now()-interval '15 minutes' and q.state='draft' and q.archived_at is null
  and (case when q.editorial then exists(select 1 from public.ootd_facebook_editorial_settings e join public.ootd_facebook_editorial_jobs j on j.queue_id=q.id where e.id and e.enabled and j.state='ready' and q.slot=j.slot and q.slot>=e.enabled_since and to_char(q.slot at time zone 'Asia/Jakarta','HH24:MI')=any(e.times) and not exists(select 1 from ootd_private.social_calendar_slots(cfg,q.slot at time zone 'Asia/Jakarta') r where r->>'channel'='facebook')) else ootd_private.social_draft_matches(cfg,q) end)
  and exists(select 1 from public.ootd_social_connection c where c.id and c.state='valid'
    and (c.expires_at is null or c.expires_at>now()) and (c.data_expires_at is null or c.data_expires_at>now()))
  and (case when q.editorial then q.platform='facebook_text' and q.content_kind='text' and q.product_id is null and q.affiliate_url='' and cardinality(q.media_paths)=0 and cardinality(q.comment_hashtags)=0 and length(q.caption) between 60 and 600 and q.caption!~*'(https?://|www\.|#)' else exists(select 1 from public.products p where p.id=q.product_id and p.status='active' and p.deleted_at is null and p.affiliate_url=q.affiliate_url) end),false);
end $$;
create or replace function public.ootd_social_publish_claim(run_ticket uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare j public.ootd_social_publications%rowtype; q public.ootd_social_queue%rowtype;
begin
 perform pg_advisory_xact_lock(704481122::bigint);
 select * into j from public.ootd_social_publications where ticket=run_ticket and dispatched_at>now()-interval '3 minutes' for update;
 if not found then return null;end if;
 if j.state='submitted' then
  -- Consume the ticket's dispatch by moving its timestamp out of the claim window.
  update public.ootd_social_publications set dispatched_at=null,next_attempt_at=now()+interval '1 minute',updated_at=now() where queue_id=j.queue_id;
  return jsonb_build_object('mode','poll','queue_id',j.queue_id,'remote_id',j.remote_id);
 end if;
 if j.state not in ('queued','retry') or j.attempts>=3 then return null;end if;
 select * into q from public.ootd_social_queue where id=j.queue_id for update;
 if not found or q.revision<>j.draft_revision or not ootd_private.social_publication_eligible(q) then
  update public.ootd_social_publications set state='failed',error_code='draft_changed',updated_at=now() where queue_id=j.queue_id;
  return null;
 end if;
 update public.ootd_social_publications set state='preparing',attempts=attempts+1,updated_at=now()
 where queue_id=j.queue_id;
 return jsonb_build_object('mode','publish','queue_id',q.id,'platform',q.platform,'product_id',q.product_id,'caption',q.caption,
 'affiliate_url',q.affiliate_url,'content_kind',q.content_kind,'media_paths',q.media_paths,'comment_hashtags',q.comment_hashtags,'editorial',q.editorial);
end $$;


revoke all on function public.ootd_facebook_editorial_save(boolean,text[],bigint),public.ootd_facebook_editorial_tick(),public.ootd_facebook_editorial_claim(uuid),public.ootd_facebook_editorial_finish(uuid,text,text,text),public.ootd_facebook_editorial_status(date) from public,anon,authenticated,service_role;
grant execute on function public.ootd_facebook_editorial_save(boolean,text[],bigint),public.ootd_facebook_editorial_claim(uuid),public.ootd_facebook_editorial_finish(uuid,text,text,text),public.ootd_facebook_editorial_status(date) to service_role;
select cron.schedule('ootd-facebook-editorial','* * * * *','select public.ootd_facebook_editorial_tick()');
