create table public.ootd_market_settings(
 id boolean primary key default true check(id),enabled boolean not null default true,
 min_age_days integer not null default 30 check(min_age_days between 1 and 365),
 interval_days integer not null default 30 check(interval_days between 1 and 365),
 run_time text not null default '02:00' check(run_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
 mode text not null default 'automatic' check(mode in ('automatic','review')),
 fields text[] not null default array['price','title','description','variants','reviews']::text[]
 check(cardinality(fields) between 1 and 5 and fields <@ array['price','title','description','variants','reviews']::text[] and array_position(fields,null) is null),
 revision bigint not null default 0,updated_at timestamptz not null default now());
alter table public.ootd_market_settings enable row level security;
revoke all on public.ootd_market_settings from anon,authenticated;
grant all on public.ootd_market_settings to service_role;
insert into public.ootd_market_settings(id) values(true);
create function ootd_private.market_settings_revision() returns trigger language plpgsql set search_path='' as $$
begin new.revision:=old.revision+1;new.updated_at:=now();return new;end $$;
revoke all on function ootd_private.market_settings_revision() from public,anon,authenticated,service_role;
create trigger market_settings_revision before update on public.ootd_market_settings for each row execute function ootd_private.market_settings_revision();
alter table public.ootd_market_recommendations add column settings_revision bigint,add column last_success_at timestamptz;
create table public.ootd_market_sync_log(
 id bigint generated always as identity primary key,product_id uuid references public.products(id) on delete set null,
 product_name text not null,checked_at timestamptz not null default now(),
 outcome text not null check(outcome in ('updated','unchanged','review','unavailable','stale')),
 before_data jsonb not null default '{}',after_data jsonb not null default '{}');
alter table public.ootd_market_sync_log enable row level security;
revoke all on public.ootd_market_sync_log from anon,authenticated;
grant all on public.ootd_market_sync_log to service_role;
grant usage,select on sequence public.ootd_market_sync_log_id_seq to service_role;
create index market_sync_log_checked_idx on public.ootd_market_sync_log(checked_at desc);
create function ootd_private.market_due() returns setof uuid language sql stable security invoker set search_path='' as $$
 select p.id from public.products p cross join public.ootd_market_settings cfg left join public.ootd_market_recommendations r on r.product_id=p.id
 where cfg.id and cfg.enabled and p.status='active' and p.deleted_at is null
 and p.first_published_at<=now()-make_interval(days=>cfg.min_age_days)
 and (r.last_success_at is null or r.last_success_at<=now()-make_interval(days=>cfg.interval_days))
 and (r.product_id is null or r.checked_at<=now()-interval '1 day' or (r.state='checking' and r.checked_at<=now()-interval '10 minutes'))
 order by r.last_success_at nulls first,p.first_published_at,p.id
$$;
revoke all on function ootd_private.market_due() from public,anon,authenticated;
grant execute on function ootd_private.market_due() to service_role;
create or replace function public.ootd_claim_market_daily(run_ticket uuid) returns table(product_id uuid,product_updated_at timestamptz,name text,note text,affiliate_url text,marketplace text)
language plpgsql security invoker set search_path='' as $$
begin
 update public.ootd_market_daily_runs r set consumed_at=now() where r.ticket=run_ticket and r.consumed_at is null and r.created_at>now()-interval '10 minutes';
 if not found then return;end if;
 return query with candidates as (
 select p.* from public.products p join (select * from ootd_private.market_due() limit 3) d on p.id=d.market_due
 ), claimed as (
 insert into public.ootd_market_recommendations as r(product_id,product_updated_at,checked_at,state,market_data,settings_revision)
 select c.id,c.updated_at,now(),'checking',null,cfg.revision from candidates c cross join public.ootd_market_settings cfg where cfg.id
 on conflict on constraint ootd_market_recommendations_pkey do update set product_updated_at=excluded.product_updated_at,checked_at=excluded.checked_at,state='checking',market_data=null,settings_revision=excluded.settings_revision
 returning r.product_id)
 select c.id,c.updated_at,c.name,c.note,c.affiliate_url,c.marketplace::text from candidates c join claimed r on r.product_id=c.id;
end $$;
create or replace function public.ootd_enqueue_market_daily() returns bigint
language plpgsql security invoker set search_path='' as $$
declare t uuid; request_id bigint;
begin
 delete from public.ootd_market_daily_runs where day<(now() at time zone 'Asia/Jakarta')::date-30;
 if not exists(select from public.ootd_market_settings where id and enabled and run_time=to_char(now() at time zone 'Asia/Jakarta','HH24:MI')) or not exists(select from ootd_private.market_due()) then return null;end if;
 insert into public.ootd_market_daily_runs(day) values((now() at time zone 'Asia/Jakarta')::date) on conflict do nothing returning ticket into t;
 if t is null then return null;end if;
 select net.http_post(url:='https://iwpnvfoyjxhgaiegnaza.supabase.co/functions/v1/ootd-caption',headers:=jsonb_build_object('Content-Type','application/json','apikey','sb_publishable_Ldoe9eBZqqHbVrNh6h2JSg_J9aOCemO','x-ootd-job-ticket',t::text),body:='{"action":"daily_market"}'::jsonb,timeout_milliseconds:=60000) into request_id;
 return request_id;
end $$;
revoke all on function public.ootd_enqueue_market_daily() from public,anon,authenticated,service_role;


alter function public.ootd_finish_market_daily(uuid,timestamptz,text,boolean,jsonb) rename to finish_market_legacy;
alter function public.finish_market_legacy(uuid,timestamptz,text,boolean,jsonb) set schema ootd_private;
revoke all on function ootd_private.finish_market_legacy(uuid,timestamptz,text,boolean,jsonb) from public,anon,authenticated,service_role;
create function public.ootd_finish_market_daily(target uuid,expected_version timestamptz,original_link text,retrieved boolean,market_data jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare p public.products%rowtype;q public.ootd_market_recommendations%rowtype;cfg public.ootd_market_settings%rowtype;
 payload jsonb:=coalesce(market_data,'{}');result jsonb;before_value jsonb;after_value jsonb;outcome text;next_version timestamptz;
begin
 select * into cfg from public.ootd_market_settings where id for share;
 select * into p from public.products where id=target for update;
 if not found then return jsonb_build_object('ready',false,'review_status','stale');end if;
 select * into q from public.ootd_market_recommendations where product_id=target for update;
 if not found or q.state<>'checking' or q.product_updated_at is distinct from expected_version then return jsonb_build_object('ready',false,'review_status','stale');end if;
 if not cfg.enabled or q.settings_revision is distinct from cfg.revision or p.updated_at is distinct from expected_version or p.affiliate_url is distinct from original_link or p.status<>'active' or p.deleted_at is not null or p.first_published_at is null or p.first_published_at>now()-make_interval(days=>cfg.min_age_days) then
  update public.ootd_market_recommendations set state='unavailable',market_data=null,checked_at=now() where product_id=target;
  insert into public.ootd_market_sync_log(product_id,product_name,outcome) values(p.id,p.name,'stale');
  return jsonb_build_object('ready',false,'review_status','stale');
 end if;
 retrieved:=retrieved and (
 ('price'=any(cfg.fields) and jsonb_typeof(payload->'price')='number' and (payload->>'price') ~ '^[0-9]{1,10}$' and (payload->>'price')::numeric between 1 and 2147483647)
 or ('title'=any(cfg.fields) and jsonb_typeof(payload->'title')='string' and length(payload->>'title') between 5 and 120)
 or ('description'=any(cfg.fields) and jsonb_typeof(payload->'description')='string' and length(payload->>'description') between 5 and 1600)
 or ('variants'=any(cfg.fields) and (coalesce(payload->'sizes','[]')<>'[]'::jsonb or coalesce(payload->'colors','[]')<>'[]'::jsonb))
 or ('reviews'=any(cfg.fields) and coalesce(payload->'reviews','[]')<>'[]'::jsonb)
 );
 before_value:=jsonb_build_object('name',p.name,'price',p.price,'note',p.note,'sizes',p.sizes,'colors',p.colors,'reviews',p.reviews);
 -- Reuse the existing validated review merger; in review mode or when unselected, do not write reviews.
 result:=ootd_private.finish_market_legacy(target,expected_version,original_link,retrieved,
 case when cfg.mode='automatic' and 'reviews'=any(cfg.fields) then payload else payload-'reviews' end);
 if retrieved and cfg.mode='automatic' then
  update public.products set
   price=case when 'price'=any(cfg.fields) and jsonb_typeof(payload->'price')='number' and (payload->>'price') ~ '^[0-9]{1,10}$' and (payload->>'price')::numeric between 1 and 2147483647 then (payload->>'price')::int else price end,
   price_checked_at=case when 'price'=any(cfg.fields) and jsonb_typeof(payload->'price')='number' and (payload->>'price') ~ '^[0-9]{1,10}$' and (payload->>'price')::numeric between 1 and 2147483647 then now() else price_checked_at end,
   name=case when 'title'=any(cfg.fields) and jsonb_typeof(payload->'title')='string' and length(payload->>'title') between 5 and 120 then payload->>'title' else name end,
   note=case when 'description'=any(cfg.fields) and jsonb_typeof(payload->'description')='string' and length(payload->>'description') between 5 and 1600 then payload->>'description' else note end,
   sizes=case when 'variants'=any(cfg.fields) and jsonb_typeof(payload->'sizes')='array' and jsonb_array_length(payload->'sizes') between 1 and 20 then payload->'sizes' else sizes end,
   colors=case when 'variants'=any(cfg.fields) and jsonb_typeof(payload->'colors')='array' and jsonb_array_length(payload->'colors') between 1 and 20 then payload->'colors' else colors end
  where id=target;
  update public.product_images set alt=(select name from public.products where id=target) where product_id=target and alt=p.name;
 end if;
 select jsonb_build_object('name',name,'price',price,'note',note,'sizes',sizes,'colors',colors,'reviews',reviews),updated_at into after_value,next_version from public.products where id=target;
 outcome:=case when not retrieved then 'unavailable' when cfg.mode='review' then 'review' when before_value=after_value then 'unchanged' else 'updated' end;
 update public.ootd_market_recommendations set product_updated_at=next_version,checked_at=now(),
 last_success_at=case when retrieved then now() else last_success_at end,
 state=case when retrieved and cfg.mode='review' then 'ready' else 'unavailable' end,
 market_data=case when retrieved and cfg.mode='review' then payload else null end where product_id=target;
 insert into public.ootd_market_sync_log(product_id,product_name,outcome,before_data,after_data) values(target,p.name,outcome,before_value,after_value);
 -- Bound operational history for the Free plan.
 delete from public.ootd_market_sync_log where checked_at<now()-interval '180 days';
 return jsonb_build_object('ready',retrieved and cfg.mode='review','review_status',result->>'review_status','outcome',outcome);
end $$;
revoke all on function public.ootd_finish_market_daily(uuid,timestamptz,text,boolean,jsonb) from public,anon,authenticated;
grant execute on function public.ootd_finish_market_daily(uuid,timestamptz,text,boolean,jsonb) to service_role;
create function public.ootd_market_status() returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('settings',to_jsonb(cfg),'eligible',(select count(*) from ootd_private.market_due()),
 'next_check',case when cfg.enabled then ((now() at time zone 'Asia/Jakarta')::date+cfg.run_time::time+case when (now() at time zone 'Asia/Jakarta')::time>=cfg.run_time::time then interval '1 day' else interval '0 days' end) at time zone 'Asia/Jakarta' else null end,
 'history',coalesce((select jsonb_agg(x) from (select id,product_name,checked_at,outcome from public.ootd_market_sync_log order by checked_at desc limit 20)x),'[]'::jsonb))
 from public.ootd_market_settings cfg where id
$$;
revoke all on function public.ootd_market_status() from public,anon,authenticated;
grant execute on function public.ootd_market_status() to service_role;
select cron.schedule('ootd-market-daily','* * * * *','select public.ootd_enqueue_market_daily()');
