-- Free-only Cloudflare Lookbook preview queue: no catalog writes or automatic retries.
create table if not exists public.ootd_free_lookbook_jobs (
 id uuid primary key default gen_random_uuid(),
 ticket uuid not null unique default gen_random_uuid(),
 product_id uuid not null,
 source_id uuid not null,
 product_version timestamptz not null,
 state text not null default 'queued' check (state in ('queued','generating','review','failed')),
 created_at timestamptz not null default now(),
 claimed_at timestamptz,
 finished_at timestamptz,
 estimated_neurons integer not null default 110 check (estimated_neurons=110),
 error_code text,
 metrics jsonb,
 unique(product_id,source_id,product_version)
);
alter table public.ootd_free_lookbook_jobs enable row level security;
revoke all on table public.ootd_free_lookbook_jobs from public,anon,authenticated;
grant select,insert,update on table public.ootd_free_lookbook_jobs to service_role;
create or replace function public.ootd_free_lookbook_reserve(target uuid, original uuid)
returns uuid language plpgsql set search_path to '' as $function$
declare v timestamptz; new_ticket uuid; utc_day timestamptz:=date_trunc('day',now() at time zone 'UTC') at time zone 'UTC';
begin
 perform pg_advisory_xact_lock(704481125::bigint);
 if (select count(*) from public.ootd_free_lookbook_jobs where created_at>=utc_day)>=2 then return null;end if;
 if exists(select 1 from public.ootd_free_lookbook_jobs where state in ('queued','generating') and created_at>now()-interval '10 minutes') then return null;end if;
 select p.updated_at into v from public.products p join public.product_images i on i.product_id=p.id where p.id=target and p.status='active' and p.deleted_at is null and i.id=original and i.url=p.id::text||'/'||i.id::text||'-1080.webp' and coalesce(i.alt,'') not like 'Visual AI:%' and coalesce(i.alt,'') not like 'Lookbook:%';
 if not found then return null;end if;
 if (select count(*) from public.product_images i where i.product_id=target and (i.alt like 'Visual AI: Lookbook · %' or i.alt like 'Lookbook:%'))>=2 then return null;end if;
 insert into public.ootd_free_lookbook_jobs(product_id,source_id,product_version) values(target,original,v) on conflict do nothing returning ticket into new_ticket;
 return new_ticket;
end $function$;
create or replace function public.ootd_free_lookbook_claim(run_ticket uuid)
returns jsonb language plpgsql set search_path to '' as $function$
declare j public.ootd_free_lookbook_jobs%rowtype;
begin
 perform pg_advisory_xact_lock(704481125::bigint);
 update public.ootd_free_lookbook_jobs t set state='generating',claimed_at=now() where t.ticket=run_ticket and t.state='queued' and t.created_at>now()-interval '5 minutes' and exists(select 1 from public.products p join public.product_images i on i.product_id=p.id where p.id=t.product_id and p.updated_at=t.product_version and p.status='active' and p.deleted_at is null and i.id=t.source_id and i.url=p.id::text||'/'||i.id::text||'-1080.webp' and coalesce(i.alt,'') not like 'Visual AI:%' and coalesce(i.alt,'') not like 'Lookbook:%') and (select count(*) from public.product_images i where i.product_id=t.product_id and (i.alt like 'Visual AI: Lookbook · %' or i.alt like 'Lookbook:%'))<2 returning * into j;
 if not found then return null;end if;
 return jsonb_build_object('id',j.id,'product_id',j.product_id,'source_id',j.source_id,'product_version',j.product_version);
end $function$;
revoke all on function public.ootd_free_lookbook_reserve(uuid,uuid) from public,anon,authenticated;
revoke all on function public.ootd_free_lookbook_claim(uuid) from public,anon,authenticated;
grant execute on function public.ootd_free_lookbook_reserve(uuid,uuid) to service_role;
grant execute on function public.ootd_free_lookbook_claim(uuid) to service_role;
