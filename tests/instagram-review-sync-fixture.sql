-- Isolated fixture only. Production has these fields and the real pg_net.
alter table public.products add column marketplace text not null default 'shopee', add column reviews jsonb not null default '[]', add column first_published_at timestamptz default now(), add column price_checked_at timestamptz, add column price integer not null default 50000;
create schema net;
create function net.http_post(url text,headers jsonb,body jsonb,timeout_milliseconds integer) returns bigint language sql as $$select 1::bigint$$;
create table public.ootd_market_recommendations (
 product_id uuid primary key references public.products(id) on delete cascade,
 product_updated_at timestamptz not null,
 checked_at timestamptz not null default now(),
 state text not null check (state in ('checking','ready','unavailable')),
 market_data jsonb,
 constraint ootd_market_data_shape check (market_data is null or jsonb_typeof(market_data)='object')
);
create table public.ootd_market_daily_runs (
 day date primary key,
 ticket uuid not null unique default gen_random_uuid(),
 created_at timestamptz not null default now(),
 consumed_at timestamptz
);
alter table public.ootd_market_recommendations enable row level security;
alter table public.ootd_market_daily_runs enable row level security;
revoke all on public.ootd_market_recommendations,public.ootd_market_daily_runs from public,anon,authenticated;
grant select,insert,update,delete on public.ootd_market_recommendations,public.ootd_market_daily_runs to service_role;
create function public.ootd_claim_market_daily(run_ticket uuid) returns table(product_id uuid,product_updated_at timestamptz,name text,note text,affiliate_url text,marketplace text)
language plpgsql security invoker set search_path='' as $$
begin
 update public.ootd_market_daily_runs r set consumed_at=now() where r.ticket=run_ticket and r.consumed_at is null and r.created_at>now()-interval '10 minutes';
 if not found then return; end if;
 return query with candidates as (
 select p.id,p.updated_at,p.name,p.note,p.affiliate_url,p.marketplace::text as market
 from public.products p left join public.ootd_market_recommendations r on r.product_id=p.id
 where p.deleted_at is null and p.status='active' and p.first_published_at<=now()-interval '30 days'
 and (p.price_checked_at is null or p.price_checked_at<=now()-interval '30 days')
 and (r.product_id is null or r.product_updated_at<>p.updated_at or r.checked_at<=now()-case when r.state='ready' then interval '2 days' else interval '7 days' end)
 order by r.checked_at nulls first,p.first_published_at,p.id limit 3
 ),claimed as (
 insert into public.ootd_market_recommendations as r(product_id,product_updated_at,checked_at,state,market_data)
 select c.id,c.updated_at,now(),'checking',null from candidates c
 on conflict on constraint ootd_market_recommendations_pkey do update set product_updated_at=excluded.product_updated_at,checked_at=excluded.checked_at,state='checking',market_data=null
 returning r.product_id
 )
 select c.id,c.updated_at,c.name,c.note,c.affiliate_url,c.market from candidates c join claimed r on r.product_id=c.id;
end $$;
revoke all on function public.ootd_claim_market_daily(uuid) from public,anon,authenticated;
grant execute on function public.ootd_claim_market_daily(uuid) to service_role;
create function public.ootd_enqueue_market_daily() returns bigint
language plpgsql security invoker set search_path='' as $$
declare t uuid; request_id bigint;
begin
 delete from public.ootd_market_daily_runs where day<(now() at time zone 'Asia/Jakarta')::date-30;
 if not exists (select 1 from public.products p left join public.ootd_market_recommendations r on r.product_id=p.id
 where p.deleted_at is null and p.status='active' and p.first_published_at<=now()-interval '30 days'
 and (p.price_checked_at is null or p.price_checked_at<=now()-interval '30 days')
 and (r.product_id is null or r.product_updated_at<>p.updated_at or r.checked_at<=now()-case when r.state='ready' then interval '2 days' else interval '7 days' end)) then return null; end if;
 insert into public.ootd_market_daily_runs(day) values((now() at time zone 'Asia/Jakarta')::date) on conflict do nothing returning ticket into t;
 if t is null then return null;end if;
 select net.http_post(url:='https://iwpnvfoyjxhgaiegnaza.supabase.co/functions/v1/ootd-caption',headers:=jsonb_build_object('Content-Type','application/json','apikey','sb_publishable_Ldoe9eBZqqHbVrNh6h2JSg_J9aOCemO','x-ootd-job-ticket',t::text),body:='{"action":"daily_market"}'::jsonb,timeout_milliseconds:=60000) into request_id;
 return request_id;
end $$;
revoke all on function public.ootd_enqueue_market_daily() from public,anon,authenticated,service_role;

update public.products set reviews='[{"source":"shopee","stars":3,"text":"Manual review retained"}]'::jsonb,updated_at=now()-interval '1 day' where id='20000000-0000-4000-8000-000000000001';
create function public.fixture_touch_product() returns trigger language plpgsql as $$ begin new.updated_at:=clock_timestamp();return new;end $$;
create trigger fixture_touch_product before update on public.products for each row execute function public.fixture_touch_product();
