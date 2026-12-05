create table public.ootd_journal_articles(
 id uuid primary key default gen_random_uuid(),
 slug text not null unique check(slug~'^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug)<=160),
 title text not null check(length(btrim(title)) between 3 and 160),
 excerpt text not null default '' check(length(excerpt)<=320),
 body text not null default '' check(length(body)<=30000),
 topic text not null default 'Inspirasi' check(topic in ('Inspirasi','Panduan','Padu padan','Perbandingan','Musiman')),
 product_ids uuid[] not null default '{}' check(cardinality(product_ids)<=5 and array_position(product_ids,null::uuid) is null),
 status text not null default 'draft' check(status in ('draft','published','archived')),
 published_at timestamptz,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 revision bigint not null default 0,
 constraint journal_publish_complete check(status<>'published' or (length(btrim(excerpt))>=20 and length(btrim(body))>=200 and published_at is not null))
);
create index ootd_journal_public_date on public.ootd_journal_articles(published_at desc,id) where status='published';
create function ootd_private.journal_stamp() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_op='UPDATE' then
  if old.published_at is not null and new.slug<>old.slug then raise exception 'published_slug_immutable';end if;
  new.published_at:=old.published_at;
  new.created_at:=old.created_at;
  new.revision:=old.revision+1;
 else
  new.published_at:=null;new.created_at:=now();new.revision:=0;
 end if;
 if new.status='published' and new.published_at is null then new.published_at:=now();end if;
 new.updated_at:=now();
 if cardinality(new.product_ids)<>(select count(distinct v) from unnest(new.product_ids) v) then raise exception 'duplicate_product';end if;
 return new;
end $$;
create trigger journal_stamp before insert or update on public.ootd_journal_articles for each row execute function ootd_private.journal_stamp();
alter table public.ootd_journal_articles enable row level security;
revoke all on public.ootd_journal_articles from public,anon,authenticated;
grant select(id,slug,title,excerpt,body,topic,product_ids,status,published_at,updated_at) on public.ootd_journal_articles to anon;
grant select,insert,update on public.ootd_journal_articles to authenticated;
create policy journal_public on public.ootd_journal_articles for select to anon,authenticated using(status='published' and published_at<=now());
create policy journal_owner_read on public.ootd_journal_articles for select to authenticated using((select public.ootd_team_owner()));
create policy journal_owner_insert on public.ootd_journal_articles for insert to authenticated with check((select public.ootd_team_owner()));
create policy journal_owner_update on public.ootd_journal_articles for update to authenticated using((select public.ootd_team_owner())) with check((select public.ootd_team_owner()));
revoke all on function ootd_private.journal_stamp() from public,anon,authenticated;
;
