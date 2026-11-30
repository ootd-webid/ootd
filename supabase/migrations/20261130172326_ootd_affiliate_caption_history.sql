create table public.ootd_caption_history (
 id bigint generated always as identity primary key,
 product_id uuid not null references public.products(id) on delete cascade,
 platform text not null check(platform in ('facebook','instagram','tiktok','shopee','comment')),
 fingerprint text not null check(length(fingerprint)=64),
 caption text not null check(length(caption) between 1 and 2500),
 created_at timestamptz not null default now(),
 unique(product_id,fingerprint)
);
create index ootd_caption_history_recent_idx on public.ootd_caption_history(product_id,platform,created_at desc);
alter table public.ootd_caption_history enable row level security;
revoke all on public.ootd_caption_history from public,anon,authenticated;
grant select,insert on public.ootd_caption_history to service_role;
grant usage,select on sequence public.ootd_caption_history_id_seq to service_role;
create table public.ootd_caption_quota (
 account uuid primary key references auth.users(id) on delete cascade,
 day date not null, daily_count integer not null,
 minute_start timestamptz not null, minute_count integer not null
);
alter table public.ootd_caption_quota enable row level security;
revoke all on public.ootd_caption_quota from public,anon,authenticated;
create function public.ootd_caption_take_quota(account_id uuid) returns boolean
language plpgsql security invoker set search_path='' as $$
declare permitted boolean;
begin
 insert into public.ootd_caption_quota as q(account,day,daily_count,minute_start,minute_count)
 values(account_id,(now() at time zone 'UTC')::date,1,date_trunc('minute',now()),1)
 on conflict(account) do update set
 day=excluded.day,
 daily_count=case when q.day=excluded.day then q.daily_count+1 else 1 end,
 minute_start=excluded.minute_start,
 minute_count=case when q.minute_start=excluded.minute_start then q.minute_count+1 else 1 end
 where (q.day<>excluded.day or q.daily_count<100) and (q.minute_start<>excluded.minute_start or q.minute_count<8)
 returning true into permitted;
 return coalesce(permitted,false);
end $$;
grant select,insert,update on public.ootd_caption_quota to service_role;
revoke all on function public.ootd_caption_take_quota(uuid) from public,anon,authenticated;
grant execute on function public.ootd_caption_take_quota(uuid) to service_role;
