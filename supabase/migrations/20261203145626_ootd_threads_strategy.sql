-- Recurring generation is independent of the publication switch. No FB/IG changes.
create table public.ootd_threads_strategy(
 id boolean primary key default true check(id),enabled boolean not null default false,
 times text[] not null default array['08:00','12:00','19:00'],
 revision bigint not null default 0,
 enabled_since timestamptz,updated_at timestamptz not null default now(),
 check(cardinality(times) between 1 and 5)
);
insert into public.ootd_threads_strategy(id) values(true);
alter table public.ootd_threads_strategy enable row level security;
revoke all on public.ootd_threads_strategy from public,anon,authenticated;
grant select,update on public.ootd_threads_strategy to service_role;
alter table public.ootd_threads_queue
 add column source text not null default 'manual' check(source in ('manual','auto')),
 add column style text not null default 'soft' check(style in ('conversation','soft','education','interaction','direct')),
 add column provider text check(provider in ('openai','gemini')),
 add column generation_attempts integer not null default 0 check(generation_attempts between 0 and 2),
 add column generation_started_at timestamptz;
alter table public.ootd_threads_queue drop constraint ootd_threads_queue_state_check;
alter table public.ootd_threads_queue add constraint ootd_threads_queue_state_check check(state in ('generating','queued','preparing','sending','published','failed','uncertain','cancelled'));
-- Each ten-day, 3-slot cycle contains 9 conversation, 9 soft, 6 education, 3 interaction, 3 direct.
create function public.ootd_threads_style(day date,idx integer,n integer) returns text language sql immutable set search_path='' as $$
 select case when n=3 then
 case idx when 1 then case when mod(day-date '2026-01-01',10)<6 then 'conversation' else 'education' end
 when 2 then case when mod(day-date '2026-01-01',10)=9 then 'direct' else 'soft' end
 else (array['interaction','conversation','education','direct','conversation','interaction','education','conversation','interaction','direct'])[1+mod(day-date '2026-01-01',10)] end
 else (array['conversation','soft','education','conversation','soft','interaction','conversation','soft','education','direct'])[1+mod((day-date '2026-01-01')*n+idx-1,10)] end
$$;
create function public.ootd_threads_save_strategy(active boolean,slots text[],expected bigint) returns boolean language plpgsql security invoker set search_path='' as $$
declare ordered text[];
begin
 if active is null or slots is null or cardinality(slots) not between 1 and 5 or exists(select 1 from unnest(slots) t where t is null or t!~'^([01][0-9]|2[0-3]):[0-5][0-9]$') or (select count(distinct t) from unnest(slots) t)<>cardinality(slots) then return false;end if;
 select array_agg(t order by t) into ordered from unnest(slots) t;
 perform pg_advisory_xact_lock(704481124::bigint);
 update public.ootd_threads_strategy set enabled=active,times=ordered,revision=revision+1,enabled_since=case when active then now() else null end,updated_at=now() where id and revision=expected;
 if not found then return false;end if;
 -- Retain cancelled/failed/published receipts, only remove unsent future automation rows.
 delete from public.ootd_threads_queue where source='auto' and state in ('generating','queued') and slot>now() and (not active or not (to_char(slot at time zone 'Asia/Jakarta','HH24:MI')=any(ordered)));
 return true;
end $$;
create function public.ootd_threads_plan_tick() returns void language plpgsql security definer set search_path='' as $$
declare cfg public.ootd_threads_strategy%rowtype; planned record; p public.products%rowtype; sty text; j public.ootd_threads_queue%rowtype; t uuid; path text; kind text; local_now timestamp:=now() at time zone 'Asia/Jakarta';
begin
 if not pg_try_advisory_xact_lock(704481124::bigint) then return;end if;
 update public.ootd_threads_queue set state='failed',error_code='generation_window_expired',updated_at=now() where state='generating' and (slot<=now() or (generation_attempts>=2 and generation_started_at<now()-interval '5 minutes'));
 select * into cfg from public.ootd_threads_strategy where id;
 if not cfg.enabled or not exists(select 1 from public.ootd_threads_connection where id and state='valid' and expires_at>now()) then return;end if;
 for planned in select d.day::date as day,s.idx::integer as idx,(d.day::date+s.t::time) at time zone 'Asia/Jakarta' as slot from generate_series(date_trunc('day',local_now),date_trunc('day',local_now+interval '24 hours'),interval '1 day') d(day) cross join unnest(cfg.times) with ordinality s(t,idx) where (d.day::date+s.t::time)>local_now+interval '2 minutes' and (d.day::date+s.t::time)<=local_now+interval '24 hours' order by 3 loop
  if exists(select 1 from public.ootd_threads_queue where slot=planned.slot) then continue;end if;
  sty:=public.ootd_threads_style(planned.day,planned.idx,cardinality(cfg.times));
  if sty in ('soft','direct') then
   select pr.* into p from public.products pr where pr.status='active' and pr.deleted_at is null and pr.affiliate_url~'^https://' order by (select max(q.slot) from public.ootd_threads_queue q where q.product_id=pr.id and q.state not in ('failed','cancelled')) nulls first,pr.created_at desc,pr.id limit 1;
   if not found then continue;end if;
   path:=null;kind:='text';
   -- Prefer the dedicated AI social cover, then a current ready original photo.
   select v into path from unnest(coalesce(public.ootd_cover_social_media(p.id,'photo'),array[]::text[])) v where public.ootd_social_media_resolve('fashion-images',v,'feed') is not null limit 1;
   if path is null then select i.url into path from public.product_images i where i.product_id=p.id and coalesce(i.alt,'') not like 'Visual AI:%' and public.ootd_social_media_resolve('fashion-images',i.url,'feed') is not null order by i.position,i.id limit 1;end if;
   if path is not null then kind:='photo';end if;
   insert into public.ootd_threads_queue(slot,product_id,product_name,affiliate_url,caption,topic,content_kind,media_paths,state,source,style) values(planned.slot,p.id,p.name,p.affiliate_url,'Menyiapkan caption','OOTD Indonesia',kind,case when path is null then array[]::text[] else array[path] end,'generating','auto',sty) on conflict(slot) do nothing;
  else
   insert into public.ootd_threads_queue(slot,product_name,affiliate_url,caption,topic,content_kind,state,source,style) values(planned.slot,'Inspirasi fashion','','Menyiapkan caption','OOTD Indonesia','text','generating','auto',sty) on conflict(slot) do nothing;
  end if;
 end loop;
 select * into j from public.ootd_threads_queue where state='generating' and source='auto' and generation_attempts<2 and slot>now() and (dispatched_at is null or dispatched_at<now()-interval '5 minutes') order by slot limit 1 for update skip locked;
 if not found then return;end if;
 t:=gen_random_uuid();
 update public.ootd_threads_queue set ticket=t,dispatched_at=now(),generation_started_at=null,generation_attempts=generation_attempts+1,updated_at=now() where id=j.id;
 perform net.http_post(url:='https://iwpnvfoyjxhgaiegnaza.supabase.co/functions/v1/ootd-caption',headers:=jsonb_build_object('Content-Type','application/json','x-ootd-threads-generation-ticket',t::text),body:='{}'::jsonb,timeout_milliseconds:=90000);
end $$;
create function public.ootd_threads_generation_claim(run_ticket uuid) returns jsonb language plpgsql security invoker set search_path='' as $$
declare j public.ootd_threads_queue%rowtype; p public.products%rowtype; recent jsonb;
begin
 update public.ootd_threads_queue set generation_started_at=now() where ticket=run_ticket and source='auto' and state='generating' and generation_started_at is null and dispatched_at>now()-interval '3 minutes' and slot>now() and exists(select 1 from public.ootd_threads_strategy where id and enabled) returning * into j;
 if not found then return null;end if;
 if j.product_id is not null then select * into p from public.products where id=j.product_id and status='active' and deleted_at is null and affiliate_url=j.affiliate_url; if not found then update public.ootd_threads_queue set state='failed',error_code='product_changed' where id=j.id;return null;end if;end if;
 select coalesce(jsonb_agg(c.caption),'[]'::jsonb) into recent from (select caption from public.ootd_threads_queue where id<>j.id and state in ('queued','published') order by slot desc limit 12) c;
 return jsonb_build_object('style',j.style,'slot',j.slot,'product',case when j.product_id is not null then jsonb_build_object('name',p.name,'note',left(p.note,1000),'sizes',p.sizes,'colors',p.colors) else null end,'affiliate_url',j.affiliate_url,'recent',recent);
end $$;
create function public.ootd_threads_generation_finish(run_ticket uuid,body text,topic_value text,ai_provider text,reason text) returns boolean language plpgsql security invoker set search_path='' as $$
declare j public.ootd_threads_queue%rowtype;
begin
 select * into j from public.ootd_threads_queue where ticket=run_ticket and state='generating' and generation_started_at is not null for update;
 if not found then return false;end if;
 if body is null then
  update public.ootd_threads_queue set state=case when generation_attempts>=2 then 'failed' else 'generating' end,error_code=coalesce(reason,'generation_failed'),updated_at=now() where id=j.id;
  return true;
 end if;
 if ai_provider not in ('openai','gemini') or ai_provider is null or length(body) not between 1 and 500 or length(topic_value) not between 1 and 50 or topic_value is null or not exists(select 1 from public.ootd_threads_strategy where id and enabled) or j.slot<=now() then return false;end if;
 if j.style in ('soft','direct') then
  if j.product_id is null or j.affiliate_url='' or right(body,length(j.affiliate_url))<>j.affiliate_url or position('#afiliasi' in body)=0 then return false;end if;
 elsif j.product_id is not null or j.affiliate_url<>'' or j.content_kind<>'text' or body~*'(https?://|www\.|#afiliasi)' then return false;end if;
 if exists(select 1 from public.ootd_threads_queue q where q.id<>j.id and q.state in ('queued','published','sending','uncertain') and lower(regexp_replace(q.caption,'[[:space:]]+',' ','g'))=lower(regexp_replace(body,'[[:space:]]+',' ','g'))) then
  update public.ootd_threads_queue set state=case when generation_attempts>=2 then 'failed' else 'generating' end,error_code='duplicate_caption',updated_at=now() where id=j.id;return false;
 end if;
 update public.ootd_threads_queue set caption=body,topic=topic_value,provider=ai_provider,state='queued',ticket=null,dispatched_at=null,error_code=null,updated_at=now() where id=j.id;
 return true;
end $$;
create or replace function public.ootd_threads_begin(run_ticket uuid,expected bigint) returns boolean language plpgsql security invoker set search_path='' as $$
begin
 perform 1 from public.ootd_threads_connection where id and enabled and state='valid' and expires_at>now() and revision=expected for update;
 if not found then return false;end if;
 update public.ootd_threads_queue q set state='sending',updated_at=now() where ticket=run_ticket and state='preparing' and slot>now()-interval '15 minutes'
 and (q.source='manual' or exists(select 1 from public.ootd_threads_strategy s where s.id and s.enabled and q.slot>=s.enabled_since and to_char(q.slot at time zone 'Asia/Jakarta','HH24:MI')=any(s.times)))
 and ((q.source='auto' and q.style in ('conversation','education','interaction') and q.product_id is null and q.affiliate_url='' and q.content_kind='text' and cardinality(q.media_paths)=0 and q.caption!~*'(https?://|www\.|#afiliasi)') or exists(select 1 from public.products p where p.id=q.product_id and p.status='active' and p.deleted_at is null and p.affiliate_url=q.affiliate_url));
 return found;
end $$;
revoke all on function public.ootd_threads_style(date,integer,integer),public.ootd_threads_save_strategy(boolean,text[],bigint),public.ootd_threads_plan_tick(),public.ootd_threads_generation_claim(uuid),public.ootd_threads_generation_finish(uuid,text,text,text,text) from public,anon,authenticated,service_role;
grant execute on function public.ootd_threads_style(date,integer,integer),public.ootd_threads_save_strategy(boolean,text[],bigint),public.ootd_threads_generation_claim(uuid),public.ootd_threads_generation_finish(uuid,text,text,text,text) to service_role;
select cron.schedule('ootd-threads-plan','* * * * *','select public.ootd_threads_plan_tick()');
