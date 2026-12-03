-- ISOLATED PostgreSQL fixture. NEVER run against an existing Supabase database.
create role anon;
create role authenticated;
create role service_role bypassrls;
create schema auth;
create schema storage;
grant usage on schema auth,storage to authenticated,anon,service_role;
create table auth.users(id uuid primary key,email text,raw_app_meta_data jsonb,banned_until timestamptz);
create table auth.sessions(id uuid primary key,user_id uuid,not_after timestamptz);
create table auth.refresh_tokens(id serial primary key,user_id varchar,revoked boolean default false);
create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb $$;
create function auth.uid() returns uuid language sql stable as $$ select (auth.jwt()->>'sub')::uuid $$;
create function public.ootd_totp_required() returns boolean language sql stable as $$ select true $$;
insert into auth.users values
('00000000-0000-4000-8000-000000000001','ootd.web.id@gmail.com','{"role":"admin"}',null),
('00000000-0000-4000-8000-000000000002','member@example.invalid','{"role":"admin"}',null);
insert into auth.sessions values
('10000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001',null),
('10000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000002',null);
create table public.products(id uuid primary key,name text not null,affiliate_url text not null,status text not null default 'active',video_path text,deleted_at timestamptz,updated_at timestamptz default now());
create table public.product_images(id uuid primary key,product_id uuid references products on delete cascade,url text);
create table public.catalog_activity(product_id uuid not null references products on delete cascade,asset_id uuid,action text not null,actor_id uuid,actor_email text,created_at timestamptz default now());
create table public.categories(id uuid primary key);
create table public.outfit_sets(id uuid primary key);
create table public.outfit_set_items(id uuid primary key);
create table public.settings(id uuid primary key);
create table public.clicks(id uuid primary key);
create table public.visits(id uuid primary key);
create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(id uuid primary key,bucket_id text,name text);
do $$ declare t text; begin foreach t in array array['products','product_images','categories','outfit_sets','outfit_set_items','settings','clicks','visits'] loop execute format('alter table public.%I enable row level security',t);execute format('grant select,insert,update,delete on public.%I to authenticated',t);execute format('create policy admin_all on public.%I for all to authenticated using ((auth.jwt()->''app_metadata''->>''role'')=''admin'') with check ((auth.jwt()->''app_metadata''->>''role'')=''admin'')',t);end loop;end $$;
alter table storage.objects enable row level security;
grant select,insert,update,delete on storage.objects to authenticated;
create policy admin_all on storage.objects for all to authenticated using((auth.jwt()->'app_metadata'->>'role')='admin') with check((auth.jwt()->'app_metadata'->>'role')='admin');
alter table public.catalog_activity enable row level security;
grant select,truncate,trigger,references on public.catalog_activity to authenticated;
create policy catalog_activity_admin on public.catalog_activity for select to authenticated using(true);
create function public.record_catalog_activity() returns trigger language plpgsql as $$ begin return new;end $$;
create trigger product_activity after insert on public.products for each row execute function public.record_catalog_activity();
create trigger photo_activity after insert on public.product_images for each row execute function public.record_catalog_activity();
insert into products(id,name,affiliate_url) values ('20000000-0000-4000-8000-000000000001','Existing','https://s.shopee.co.id/legacy?x=1');
insert into catalog_activity(product_id,action,actor_id,actor_email) values('20000000-0000-4000-8000-000000000001','create','00000000-0000-4000-8000-000000000001','ootd.web.id@gmail.com');
