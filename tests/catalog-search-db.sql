create schema extensions;
create role anon;
create role authenticated;
create role service_role;
create schema cron;
create schema net;
create function cron.schedule(text,text,text) returns bigint language sql as $$ select 1::bigint $$;
create function net.http_post(url text, headers jsonb, body jsonb, timeout_milliseconds integer) returns bigint language sql as $$ select 1::bigint $$;
create table public.categories (id uuid primary key, name text, is_visible boolean);
create table public.products (
 id uuid primary key, name text, category_id uuid, audience text, colors text[], sizes text[],
 note text, status text, deleted_at timestamptz, price integer
);
create table public.product_images (id uuid primary key, product_id uuid, url text, position integer);
\ir ../supabase/migrations/20261206150033_ootd_catalog_search.sql

insert into public.categories values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','Abaya',true);
insert into public.products values ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb','Abaya hitam','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','women',array['hitam'],array['M'],'Contoh','active',null,150000);
update ootd_search_private.settings set photo_enabled=true,photo_day=3;
update ootd_search_private.dispatch set ticket='cccccccc-cccc-cccc-cccc-cccccccccccc',next_at=now()+interval '2 minutes';

do $$
declare item jsonb;
 vector extensions.vector := (array[1::real]||array_fill(0::real,array[767]))::extensions.vector;
begin
 if has_function_privilege('anon','public.ootd_search_reserve(text)','EXECUTE') then raise exception 'anonymous quota access'; end if;
 if has_schema_privilege('authenticated','ootd_search_private','USAGE') then raise exception 'private schema access'; end if;
 item:=public.ootd_search_index_claim('cccccccc-cccc-cccc-cccc-cccccccccccc');
 if item is null or item->>'name'<>'Abaya hitam' then raise exception 'index did not claim source'; end if;
 if public.ootd_search_index_claim('cccccccc-cccc-cccc-cccc-cccccccccccc') is not null then raise exception 'ticket reused'; end if;
 if not public.ootd_search_index_store((item->>'id')::uuid,item->>'fingerprint',null,vector,null) then raise exception 'index did not store'; end if;
 if not (public.ootd_search_features()->>'text')::boolean then raise exception 'text index not visible'; end if;
 if (select count(*) from public.ootd_search_matches(vector,false,150000))<>1 then raise exception 'eligible product not found'; end if;
 if exists(select 1 from public.ootd_search_matches(vector,false,149999)) then raise exception 'price cap ignored'; end if;
 if not public.ootd_search_reserve('photo') or not public.ootd_search_reserve('photo') or public.ootd_search_reserve('photo') then raise exception 'photo cutoff failed'; end if;
 if not public.ootd_search_reserve('text') then raise exception 'photo cutoff consumed text quota'; end if;
 update public.products set deleted_at=now();
 if exists(select 1 from public.ootd_search_matches(vector,false,null)) then raise exception 'deleted product leaked'; end if;
end;
$$;

\ir ../supabase/migrations/20261208180500_ootd_retire_photo_search.sql
update public.products set deleted_at=null;
do $$ declare v extensions.vector := (array[1::real]||array_fill(0::real,array[767]))::extensions.vector;
begin
 if public.ootd_search_reserve('photo') or (public.ootd_search_features()->>'photo')::boolean then raise exception 'Photo search remains enabled';end if;
 if exists(select 1 from public.ootd_search_matches(v,true,null)) then raise exception 'Photo match remains enabled';end if;
 if (select count(*) from public.ootd_search_matches(v,false,150000))<>1 then raise exception 'Existing text embedding lost';end if;
 if exists(select 1 from information_schema.columns where table_schema='ootd_search_private' and table_name='vectors' and column_name in ('photo_id','photo_embedding')) then raise exception 'Photo embeddings remain';end if;
end $$;
