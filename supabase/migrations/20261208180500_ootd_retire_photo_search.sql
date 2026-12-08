-- Initialize pgvector in this migration connection before setting its user GUC.
select '[1,2]'::extensions.vector operator(extensions.<=>) '[1,2]'::extensions.vector;
-- Keep existing RPC signatures for rolling deployment; photo input fails closed.
create or replace function public.ootd_search_features() returns jsonb language sql stable
security definer set search_path = '' as $$
  select jsonb_build_object(
    'text', s.text_enabled and exists(select 1 from ootd_search_private.vectors where text_embedding is not null),
    'photo', false)
  from ootd_search_private.settings s;
$$;
create or replace function public.ootd_search_reserve(request_kind text) returns boolean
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
    when 'index' then
      if not cfg.text_enabled then return false; end if;
      daily_cap := cfg.index_day; minute_cap := 2;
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
create or replace function public.ootd_search_index_store(target uuid, revision text, indexed_photo uuid, text_vector extensions.vector, photo_vector extensions.vector)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if indexed_photo is not null or photo_vector is not null or text_vector is null then return false; end if;
  update ootd_search_private.vectors v
  set fingerprint=revision, text_embedding=text_vector, attempted_at=now()
  where v.product_id=target and exists(
    select 1 from ootd_search_private.sources s where s.id=target and s.fingerprint=revision
  );
  return found;
end;
$$;
create or replace function public.ootd_search_matches(query_vector extensions.vector, use_photo boolean, ceiling integer default null)
returns table(product_id uuid) language plpgsql stable
security definer set search_path = '' set hnsw.iterative_scan = 'strict_order' as $$
begin
  if use_photo is distinct from false then return; end if;
    return query
    select v.product_id from ootd_search_private.vectors v
    join public.products p on p.id=v.product_id
    join public.categories c on c.id=p.category_id and c.is_visible
    where v.text_embedding is not null and p.status='active' and p.deleted_at is null
      and (ceiling is null or p.price <= ceiling)
      and (v.text_embedding operator(extensions.<=>) query_vector) < 0.70
    order by v.text_embedding operator(extensions.<=>) query_vector limit 48;
end;
$$;
-- Preserve text embeddings whose old source fingerprint is still current.
update ootd_search_private.vectors v set fingerprint=md5(jsonb_build_array(p.name,c.name,p.audience,p.colors,p.sizes,p.note)::text)
from ootd_search_private.sources s join public.products p on p.id=s.id join public.categories c on c.id=p.category_id
where v.product_id=s.id and v.fingerprint=s.fingerprint;
create or replace view ootd_search_private.sources as
select p.id,p.name,left(concat_ws(' · ',p.name,c.name,p.audience::text,p.colors::text,p.sizes::text,p.note),2400) as description,
null::uuid as photo_id,null::text as photo_path,
md5(jsonb_build_array(p.name,c.name,p.audience,p.colors,p.sizes,p.note)::text) as fingerprint
from public.products p join public.categories c on c.id=p.category_id and c.is_visible where p.status='active' and p.deleted_at is null;
drop index ootd_search_private.ootd_search_photo_hnsw;
alter table ootd_search_private.vectors drop column photo_id, drop column photo_embedding;
alter table ootd_search_private.settings drop column photo_enabled, drop column photo_day;
delete from ootd_search_private.usage where kind='photo';
