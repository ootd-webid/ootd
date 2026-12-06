create extension if not exists vector with schema extensions;
create schema if not exists ootd_search_private;
revoke all on schema ootd_search_private from public, anon, authenticated;

create table ootd_search_private.settings (
  singleton boolean primary key default true check (singleton),
  text_enabled boolean not null default true,
  photo_enabled boolean not null default false,
  text_day integer not null default 100 check (text_day between 1 and 100000),
  photo_day integer not null default 30 check (photo_day between 2 and 100000),
  index_day integer not null default 100 check (index_day between 2 and 100000)
);
insert into ootd_search_private.settings default values;

create table ootd_search_private.vectors (
  product_id uuid primary key references public.products(id) on delete cascade,
  fingerprint text,
  photo_id uuid,
  text_embedding extensions.vector(768),
  photo_embedding extensions.vector(768),
  attempted_at timestamptz not null default now()
);
create index ootd_search_text_hnsw on ootd_search_private.vectors using hnsw (text_embedding extensions.vector_cosine_ops) where text_embedding is not null;
create index ootd_search_photo_hnsw on ootd_search_private.vectors using hnsw (photo_embedding extensions.vector_cosine_ops) where photo_embedding is not null;

create table ootd_search_private.usage (
  kind text primary key,
  day date not null,
  day_count integer not null,
  minute timestamptz not null,
  minute_count integer not null
);
create table ootd_search_private.dispatch (
  singleton boolean primary key default true check (singleton),
  ticket uuid,
  next_at timestamptz not null default now()
);
insert into ootd_search_private.dispatch default values;

create function public.ootd_search_features() returns jsonb language sql stable
security definer set search_path = '' as $$
  select jsonb_build_object(
    'text', s.text_enabled and exists(select 1 from ootd_search_private.vectors where text_embedding is not null),
    'photo', s.photo_enabled and exists(select 1 from ootd_search_private.vectors where photo_embedding is not null))
  from ootd_search_private.settings s;
$$;

create function public.ootd_search_reserve(request_kind text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  cfg ootd_search_private.settings%rowtype;
  daily_cap integer;
  minute_cap integer;
  units integer := 1;
  pacific_day date := timezone('America/Los_Angeles', now())::date;
  current_minute timestamptz := date_trunc('minute', now());
  admitted integer;
begin
  select * into cfg from ootd_search_private.settings;
  case request_kind
    when 'text' then
      if not cfg.text_enabled then return false; end if;
      daily_cap := cfg.text_day; minute_cap := 8;
    when 'photo' then
      if not cfg.photo_enabled then return false; end if;
      daily_cap := floor(cfg.photo_day * 0.8); minute_cap := 3;
    when 'index' then
      if not (cfg.text_enabled or cfg.photo_enabled) then return false; end if;
      daily_cap := cfg.index_day; minute_cap := 2; units := 2;
    else return false;
  end case;
  insert into ootd_search_private.usage as u(kind, day, day_count, minute, minute_count)
  values (request_kind, pacific_day, units, current_minute, units)
  on conflict(kind) do update
  set day = excluded.day,
      day_count = case when u.day = excluded.day then u.day_count + units else units end,
      minute = excluded.minute,
      minute_count = case when u.minute = excluded.minute then u.minute_count + units else units end
  where (u.day <> excluded.day or u.day_count + units <= daily_cap)
    and (u.minute <> excluded.minute or u.minute_count + units <= minute_cap)
  returning day_count into admitted;
  return admitted is not null;
end;
$$;

create view ootd_search_private.sources as
select p.id, p.name,
       left(concat_ws(' · ', p.name, c.name, p.audience::text, p.colors::text,
         p.sizes::text, p.note), 2400) as description,
       i.id as photo_id, i.url as photo_path,
       md5(jsonb_build_array(p.name, c.name, p.audience, p.colors, p.sizes, p.note, i.id, i.url)::text) as fingerprint
from public.products p
join public.categories c on c.id=p.category_id and c.is_visible
left join lateral (
  select f.id, f.url from public.product_images f where f.product_id=p.id order by f.position, f.id limit 1
) i on true
where p.status='active' and p.deleted_at is null;

create function public.ootd_search_index_claim(run_ticket uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare candidate record;
begin
  update ootd_search_private.dispatch set ticket=null
  where singleton and ticket=run_ticket and now()<next_at;
  if not found then return null; end if;
  select s.* into candidate
  from ootd_search_private.sources s left join ootd_search_private.vectors v on v.product_id=s.id
  where (v.fingerprint is distinct from s.fingerprint)
    and (v.attempted_at is null or v.attempted_at < now()-interval '30 minutes')
  order by v.attempted_at nulls first, s.id limit 1;
  if not found or not public.ootd_search_reserve('index') then return null; end if;
  insert into ootd_search_private.vectors(product_id,attempted_at) values(candidate.id,now())
  on conflict(product_id) do update set attempted_at=excluded.attempted_at;
  return to_jsonb(candidate);
end;
$$;

create function public.ootd_search_index_store(target uuid, revision text, indexed_photo uuid, text_vector extensions.vector, photo_vector extensions.vector)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  update ootd_search_private.vectors v
  set fingerprint=case when indexed_photo is not null and photo_vector is null then null else revision end,
      photo_id=indexed_photo, text_embedding=text_vector,
      photo_embedding=photo_vector, attempted_at=now()
  where v.product_id=target and exists(
    select 1 from ootd_search_private.sources s where s.id=target and s.fingerprint=revision
  );
  return found;
end;
$$;

create function public.ootd_search_matches(query_vector extensions.vector, use_photo boolean, ceiling integer default null)
returns table(product_id uuid) language plpgsql stable
security definer set search_path = '' set hnsw.iterative_scan = 'strict_order' as $$
begin
  if use_photo then
    return query
    select v.product_id from ootd_search_private.vectors v
    join public.products p on p.id=v.product_id
    join public.categories c on c.id=p.category_id and c.is_visible
    where v.photo_embedding is not null and p.status='active' and p.deleted_at is null
      and (ceiling is null or p.price <= ceiling)
      and v.photo_id=(select f.id from public.product_images f where f.product_id=p.id order by f.position, f.id limit 1)
      and (v.photo_embedding operator(extensions.<=>) query_vector) < 0.70
    order by v.photo_embedding operator(extensions.<=>) query_vector limit 48;
  else
    return query
    select v.product_id from ootd_search_private.vectors v
    join public.products p on p.id=v.product_id
    join public.categories c on c.id=p.category_id and c.is_visible
    where v.text_embedding is not null and p.status='active' and p.deleted_at is null
      and (ceiling is null or p.price <= ceiling)
      and (v.text_embedding operator(extensions.<=>) query_vector) < 0.70
    order by v.text_embedding operator(extensions.<=>) query_vector limit 48;
  end if;
end;
$$;

create function ootd_search_private.tick() returns void
language plpgsql security definer set search_path = '' as $$
declare run_ticket uuid := gen_random_uuid();
begin
  update ootd_search_private.dispatch set ticket=run_ticket, next_at=now()+interval '2 minutes'
  where singleton and next_at<=now();
  if not found then return; end if;
  perform net.http_post(
    url:='https://iwpnvfoyjxhgaiegnaza.supabase.co/functions/v1/ootd-search/index',
    headers:=jsonb_build_object('Content-Type','application/json','x-ootd-search-ticket',run_ticket::text),
    body:='{}'::jsonb, timeout_milliseconds:=45000);
end;
$$;

revoke all on all functions in schema ootd_search_private from public, anon, authenticated;
revoke all on function public.ootd_search_features(), public.ootd_search_reserve(text),
  public.ootd_search_index_claim(uuid), public.ootd_search_index_store(uuid,text,uuid,extensions.vector,extensions.vector),
  public.ootd_search_matches(extensions.vector,boolean,integer) from public, anon, authenticated;
grant execute on function public.ootd_search_features(), public.ootd_search_reserve(text),
  public.ootd_search_index_claim(uuid), public.ootd_search_index_store(uuid,text,uuid,extensions.vector,extensions.vector),
  public.ootd_search_matches(extensions.vector,boolean,integer) to service_role;

select cron.schedule('ootd-search-index','*/2 * * * *','select ootd_search_private.tick()');
