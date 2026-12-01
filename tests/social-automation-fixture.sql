-- Test stand-ins for Vault and Cron only, never deploy these.
create schema vault;
create table vault.secrets(id uuid primary key default gen_random_uuid(),secret text not null,name text);
create view vault.decrypted_secrets as select id,secret as decrypted_secret from vault.secrets;
create function vault.create_secret(value text,label text,description text) returns uuid language sql as $$ insert into vault.secrets(secret,name) values(value,label) returning id $$;
create function vault.update_secret(sid uuid,value text) returns void language sql as $$ update vault.secrets set secret=value where id=sid $$;
create schema cron;
create function cron.schedule(name text,pattern text,command text) returns bigint language sql as $$ select 1::bigint $$;
alter table public.products add column note text,add column created_at timestamptz default now();
create table public.ootd_caption_history(product_id uuid,platform text,caption text,created_at timestamptz default now());
insert into public.product_images(id,product_id,url) values('30000000-0000-4000-8000-000000000009','20000000-0000-4000-8000-000000000001','fixture.webp');
