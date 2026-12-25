-- Bounded, independent Drive recovery export. Never export authentication or API credentials.
create table public.ootd_db_backup_runs (
 day date primary key,ticket uuid not null unique default gen_random_uuid(),
 state text not null default 'queued' check(state in ('queued','working','ready','failed')),
 started_at timestamptz,finished_at timestamptz,bytes bigint,sha256 text,error_code text,
 counts jsonb
);
alter table public.ootd_db_backup_runs enable row level security;
revoke all on table public.ootd_db_backup_runs from public,anon,authenticated;
grant select,insert,update on table public.ootd_db_backup_runs to service_role;
create or replace function public.ootd_db_backup_dispatch()
returns bigint language plpgsql set search_path to '' as $$
declare t uuid;r bigint;
begin
 update public.ootd_db_backup_runs set state='failed',error_code='backup_timeout',finished_at=now() where state in ('queued','working') and day<(now() at time zone 'Asia/Jakarta')::date;
 delete from public.ootd_db_backup_runs where day<(now() at time zone 'Asia/Jakarta')::date-30;
 insert into public.ootd_db_backup_runs(day) values((now() at time zone 'Asia/Jakarta')::date) on conflict do nothing returning ticket into t;
 if t is null then return null;end if;
 select net.http_post(url:='https://iwpnvfoyjxhgaiegnaza.supabase.co/functions/v1/ootd-drive-archive',headers:=jsonb_build_object('Content-Type','application/json','x-ootd-backup-ticket',t::text),body:='{}'::jsonb,timeout_milliseconds:=120000) into r;
 return r;
end $$;
create or replace function public.ootd_db_backup_claim(run_ticket uuid)
returns jsonb language plpgsql set search_path to '' as $$
declare d date; result jsonb;
begin
 update public.ootd_db_backup_runs set state='working',started_at=now()
 where ticket=run_ticket and state='queued' and day=(now() at time zone 'Asia/Jakarta')::date returning day into d;
 if not found then return null;end if;
 -- Single statement snapshot; explicit table allowlist. Drafts are records, never replay instructions.
 select jsonb_build_object('schema_version',1,'backup_day',d,'captured_at',now(),'restore_mode','manual_review_no_automatic_replay',
 'products',coalesce((select jsonb_agg(to_jsonb(p)-'studio_author_proof' order by p.id) from public.products p),'[]'::jsonb),
 'categories',coalesce((select jsonb_agg(to_jsonb(c) order by c.id) from public.categories c),'[]'::jsonb),
 'product_images',coalesce((select jsonb_agg(to_jsonb(i) order by i.product_id,i.position,i.id) from public.product_images i),'[]'::jsonb),
 'journal_articles',coalesce((select jsonb_agg(to_jsonb(a) order by a.id) from public.ootd_journal_articles a),'[]'::jsonb),
 'meta_drafts',coalesce((select jsonb_agg(to_jsonb(q) order by q.slot,q.id) from public.ootd_social_queue q where q.slot>now() and q.state='draft' and q.archived_at is null),'[]'::jsonb),
 'threads_drafts',coalesce((select jsonb_agg(jsonb_build_object('id',q.id,'slot',q.slot,'product_id',q.product_id,'product_name',q.product_name,'affiliate_url',q.affiliate_url,'caption',q.caption,'topic',q.topic,'content_kind',q.content_kind,'media_paths',q.media_paths,'state',q.state,'provider',q.provider) order by q.slot,q.id) from public.ootd_threads_queue q where q.slot>now() and q.state='queued'),'[]'::jsonb),
 'settings',jsonb_build_object('social',(select to_jsonb(c) from public.ootd_social_settings c where id),'threads',(select to_jsonb(c) from public.ootd_threads_strategy c where id),'journal',(select to_jsonb(c) from public.ootd_journal_settings c where id),'market',(select to_jsonb(c) from public.ootd_market_settings c where id),'facebook',(select to_jsonb(c) from public.ootd_facebook_editorial_settings c where id),'instagram',(select to_jsonb(c) from public.ootd_instagram_editorial_settings c where id),'funnel',(select jsonb_agg(to_jsonb(c) order by c.channel) from public.ootd_funnel_targets c)),
 'media_archive',coalesce((select jsonb_agg(jsonb_build_object('archive_key',a.archive_key,'drive_id',a.drive_id,'product_id',a.product_id,'sha256',a.sha256,'bytes',a.bytes,'mime',a.mime,'source_path',a.source_path,'source_bucket',a.source_bucket,'quality',a.quality) order by a.archive_key) from public.ootd_drive_objects a where a.product_id is not null and a.verified_at is not null and a.archive_key like 'asset:%'),'[]'::jsonb)
 ) into result;
 return result;
end $$;
revoke all on function public.ootd_db_backup_dispatch(),public.ootd_db_backup_claim(uuid) from public,anon,authenticated;
grant execute on function public.ootd_db_backup_dispatch(),public.ootd_db_backup_claim(uuid) to service_role;
select cron.schedule('ootd-db-recovery-backup','20 20 * * *','select public.ootd_db_backup_dispatch()') where not exists(select 1 from cron.job where jobname='ootd-db-recovery-backup');
