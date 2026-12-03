-- Isolated storage schema extensions for the social media rendition tests.
create table if not exists storage.buckets(id text primary key,name text not null,public boolean not null default false,file_size_limit bigint,allowed_mime_types text[]);
alter table storage.objects add column if not exists updated_at timestamptz not null default now();
