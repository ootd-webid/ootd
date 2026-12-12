-- Retain prior manual and rejected previews alongside the branded pilot.
alter table public.ootd_free_lookbook_jobs add column automated_brand boolean not null default false;
alter table public.ootd_free_lookbook_jobs drop constraint ootd_free_lookbook_source_mode_key;
alter table public.ootd_free_lookbook_jobs add constraint ootd_free_lookbook_source_mode_key
unique(product_id,source_id,product_version,mode,automated_brand);

create function ootd_private.dispatch_branded_primary_lookbook()
returns void language plpgsql security definer set search_path='' as $$
declare
 candidate record;
 run_ticket uuid;
 utc_day timestamptz := date_trunc('day',now() at time zone 'UTC') at time zone 'UTC';
begin
 if not pg_try_advisory_xact_lock(704481125::bigint) then return; end if;
 if (select count(*) from public.ootd_free_lookbook_jobs where mode='cloudflare' and created_at>=utc_day)>=5
    or exists(select 1 from public.ootd_free_lookbook_jobs where state in ('queued','generating') and created_at>now()-interval '15 minutes')
    or (select coalesce(sum(case when metadata->>'size' ~ '^[0-9]+$' then (metadata->>'size')::bigint else 0 end),0) from storage.objects)>=800000000
 then return; end if;

 select p.id as product_id,p.updated_at,i.id as source_id into candidate
 from public.products p
 join public.product_images i on i.product_id=p.id and i.position=0
 join storage.objects src on src.bucket_id='fashion-images' and src.name=i.url
 where p.status='active' and p.deleted_at is null
   and p.first_published_at>='2026-12-12 07:14:33.760657+00'::timestamptz
   and i.url=p.id::text||'/'||i.id::text||'-1080.webp'
   and coalesce(i.alt,'') not like 'Visual AI:%' and coalesce(i.alt,'') not like 'Lookbook:%'
   and (select count(*) from public.product_images pi where pi.product_id=p.id)<60
   and not exists(select 1 from public.product_images old where old.product_id=p.id and (old.alt like 'Visual AI: Lookbook · %' or old.alt like 'Lookbook:%'))
   and not exists(select 1 from public.ootd_free_lookbook_jobs j where j.product_id=p.id and (j.state in ('approved','published') or (j.automated_brand and (j.product_version=p.updated_at or j.state in ('queued','generating','review')))))
 order by p.first_published_at,p.id limit 1;
 if not found then return; end if;

 insert into public.ootd_free_lookbook_jobs(product_id,source_id,product_version,mode,estimated_neurons,automated_brand)
 values(candidate.product_id,candidate.source_id,candidate.updated_at,'cloudflare',140,true)
 on conflict do nothing returning ticket into run_ticket;
 if run_ticket is null then return; end if;
 perform net.http_post(url:='https://iwpnvfoyjxhgaiegnaza.supabase.co/functions/v1/ootd-cloudflare-lookbook',
  headers:=jsonb_build_object('Content-Type','application/json','x-ootd-free-lookbook-ticket',run_ticket::text),
  body:='{}'::jsonb,timeout_milliseconds:=115000);
end;
$$;
revoke all on function ootd_private.dispatch_branded_primary_lookbook() from public,anon,authenticated;
select cron.schedule('ootd-branded-primary-lookbook','*/5 * * * *',$job$select ootd_private.dispatch_branded_primary_lookbook()$job$);
