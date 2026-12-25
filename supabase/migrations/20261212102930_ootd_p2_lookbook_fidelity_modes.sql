-- Only normalize already installed, verified-path legacy Lookbooks; preserve variant label and bytes.
update public.product_images i set alt='Visual AI: Lookbook · '||btrim(substr(i.alt,10))
from public.products p
where p.id=i.product_id and p.status='active' and p.deleted_at is null and i.position<2
and i.alt like 'Lookbook:%' and i.url=p.id::text||'/'||i.id::text||'-1080.webp'
and exists(select 1 from storage.objects o where o.bucket_id='fashion-images' and o.name=i.url)
and exists(select 1 from storage.objects o where o.bucket_id='fashion-images' and o.name=replace(i.url,'-1080.webp','-360.webp'))
and not exists(select 1 from public.ootd_free_lookbook_jobs j where j.id=i.id and j.state<>'published');
alter table public.ootd_free_lookbook_jobs add column mode text not null default 'cloudflare' check(mode in ('preserve','cloudflare'));
alter table public.ootd_free_lookbook_jobs drop constraint ootd_free_lookbook_jobs_estimated_neurons_check,
 add constraint ootd_free_lookbook_jobs_estimated_neurons_check check((mode='preserve' and estimated_neurons=0) or (mode='cloudflare' and estimated_neurons between 110 and 140));
alter table public.ootd_free_lookbook_jobs drop constraint ootd_free_lookbook_jobs_product_id_source_id_product_versio_key,
 add constraint ootd_free_lookbook_source_mode_key unique(product_id,source_id,product_version,mode);
create or replace function public.ootd_free_lookbook_reserve(target uuid, original uuid, render_mode text)
returns uuid language plpgsql set search_path to '' as $function$
declare v timestamptz; new_ticket uuid; utc_day timestamptz:=date_trunc('day',now() at time zone 'UTC') at time zone 'UTC';
begin
 if render_mode is null or render_mode not in ('preserve','cloudflare') then return null;end if;
 perform pg_advisory_xact_lock(704481125::bigint);
 if (select count(*) from public.ootd_free_lookbook_jobs where mode=render_mode and created_at>=utc_day)>=2 then return null;end if;
 if exists(select 1 from public.ootd_free_lookbook_jobs where state in ('queued','generating') and created_at>now()-interval '10 minutes') then return null;end if;
 select p.updated_at into v from public.products p join public.product_images i on i.product_id=p.id where p.id=target and p.status='active' and p.deleted_at is null and i.id=original and i.url=p.id::text||'/'||i.id::text||'-1080.webp' and coalesce(i.alt,'') not like 'Visual AI:%' and coalesce(i.alt,'') not like 'Lookbook:%';
 if not found then return null;end if;
 if (select count(*) from public.product_images i where i.product_id=target and (i.alt like 'Visual AI: Lookbook · %' or i.alt like 'Lookbook:%'))>=2 then return null;end if;
 if exists(select 1 from public.ootd_free_lookbook_jobs j where j.product_id=target and j.source_id=original and j.state in ('review','approved','published')) then return null;end if;
 insert into public.ootd_free_lookbook_jobs(product_id,source_id,product_version,mode,estimated_neurons) values(target,original,v,render_mode,case when render_mode='preserve' then 0 else 140 end) on conflict do nothing returning ticket into new_ticket;
 return new_ticket;
end $function$;
create or replace function public.ootd_free_lookbook_reserve(target uuid, original uuid)
returns uuid language sql set search_path to '' as $$select public.ootd_free_lookbook_reserve(target,original,'cloudflare')$$;
revoke all on function public.ootd_free_lookbook_reserve(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.ootd_free_lookbook_reserve(uuid,uuid,text) to service_role;
create or replace function public.ootd_free_lookbook_claim(run_ticket uuid)
returns jsonb language plpgsql set search_path to '' as $function$
declare j public.ootd_free_lookbook_jobs%rowtype;
begin
 perform pg_advisory_xact_lock(704481125::bigint);
 update public.ootd_free_lookbook_jobs t set state='generating',claimed_at=now() where t.ticket=run_ticket and t.state='queued' and t.created_at>now()-interval '5 minutes' and exists(select 1 from public.products p join public.product_images i on i.product_id=p.id where p.id=t.product_id and p.updated_at=t.product_version and p.status='active' and p.deleted_at is null and i.id=t.source_id and i.url=p.id::text||'/'||i.id::text||'-1080.webp' and coalesce(i.alt,'') not like 'Visual AI:%' and coalesce(i.alt,'') not like 'Lookbook:%') and (select count(*) from public.product_images i where i.product_id=t.product_id and (i.alt like 'Visual AI: Lookbook · %' or i.alt like 'Lookbook:%'))<2 returning * into j;
 if not found then return null;end if;
 return jsonb_build_object('id',j.id,'product_id',j.product_id,'source_id',j.source_id,'product_version',j.product_version,'mode',j.mode);
end $function$;
