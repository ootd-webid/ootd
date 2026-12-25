-- One-time, versioned catalog rewrite. Preserve original facts and product identity.
create table public.ootd_catalog_refresh_jobs (
 product_id uuid primary key references public.products(id) on delete cascade,
 source_updated_at timestamptz not null, source_name text not null, source_note text not null,
 state text not null default 'queued' check(state in ('queued','generating','candidate','applied','failed','cancelled')),
 attempts integer not null default 0 check(attempts between 0 and 2), ticket uuid unique,
 dispatched_at timestamptz, claimed_at timestamptz, candidate text,
 provider text check(provider in ('openai','gemini')), reason text,
 created_at timestamptz not null default now(), finished_at timestamptz
);
alter table public.ootd_catalog_refresh_jobs enable row level security;
revoke all on public.ootd_catalog_refresh_jobs from public,anon,authenticated;
grant select,insert,update,delete on public.ootd_catalog_refresh_jobs to service_role;
create function public.ootd_catalog_refresh_claim(run_ticket uuid) returns jsonb language plpgsql set search_path='' as $$
declare j public.ootd_catalog_refresh_jobs%rowtype;
begin
 update public.ootd_catalog_refresh_jobs r set claimed_at=now()
 where r.ticket=run_ticket and r.state='generating' and r.claimed_at is null and r.dispatched_at>now()-interval '3 minutes'
 and exists(select 1 from public.products p where p.id=r.product_id and p.status='active' and p.deleted_at is null and p.updated_at=r.source_updated_at and p.name=r.source_name and coalesce(p.note,'')=r.source_note)
 returning * into j;
 if not found then return null;end if;
 return jsonb_build_object('name',j.source_name,'note',j.source_note);
end $$;
create function public.ootd_catalog_refresh_finish(run_ticket uuid, body text, ai_provider text, failure text) returns boolean language plpgsql set search_path='' as $$
declare j public.ootd_catalog_refresh_jobs%rowtype;
begin
 select * into j from public.ootd_catalog_refresh_jobs where ticket=run_ticket and state='generating' and claimed_at is not null for update;
 if not found then return false;end if;
 if body is null or char_length(body) not between 10 and 2400 or body~*'(https?://|www\.|<[^>]+>|#)' or ai_provider is null or ai_provider not in ('openai','gemini') or btrim(body)=btrim(j.source_note) then
  update public.ootd_catalog_refresh_jobs set state=case when attempts<2 then 'queued' else 'failed' end,ticket=null,claimed_at=null,reason=case when failure~'^[a-z0-9_]{1,80}$' then failure else 'quality_rejected' end,finished_at=case when attempts>=2 then now() end where product_id=j.product_id;
  return false;
 end if;
 update public.ootd_catalog_refresh_jobs set state='candidate',candidate=body,provider=ai_provider,ticket=null,reason=null where product_id=j.product_id;
 return true;
end $$;
create function public.ootd_catalog_refresh_tick() returns bigint language plpgsql set search_path='' as $$
declare j public.ootd_catalog_refresh_jobs%rowtype; req bigint;
begin
 if not pg_try_advisory_xact_lock(704481148::bigint) then return null;end if;
 update public.ootd_catalog_refresh_jobs r set state='cancelled',ticket=null,reason='source_changed',finished_at=now()
 where r.state in ('queued','generating','candidate') and not exists(select 1 from public.products p where p.id=r.product_id and p.status='active' and p.deleted_at is null and p.updated_at=r.source_updated_at and p.name=r.source_name and coalesce(p.note,'')=r.source_note);
 update public.ootd_catalog_refresh_jobs set state=case when attempts<2 then 'queued' else 'failed' end,ticket=null,claimed_at=null,reason='generation_timeout',finished_at=case when attempts>=2 then now() end where state='generating' and dispatched_at<now()-interval '5 minutes';
 -- Wait for the draft snapshot batch before changing product timestamps.
 if exists(select 1 from public.ootd_draft_refresh_jobs where engine_version='2.0' and state in ('queued','generating','candidate')) or exists(select 1 from public.ootd_scheduled_caption_jobs where state='generating') then return null;end if;
 select * into j from public.ootd_catalog_refresh_jobs where state='candidate' order by created_at,product_id limit 1 for update skip locked;
 if found then
  update public.products set note=j.candidate where id=j.product_id and status='active' and deleted_at is null and updated_at=j.source_updated_at and name=j.source_name and coalesce(note,'')=j.source_note;
  if found then update public.ootd_catalog_refresh_jobs set state='applied',finished_at=now() where product_id=j.product_id;
  else update public.ootd_catalog_refresh_jobs set state='cancelled',reason='source_changed',finished_at=now() where product_id=j.product_id;end if;
  return null;
 end if;
 if exists(select 1 from public.ootd_catalog_refresh_jobs where state='generating') then return null;end if;
 select * into j from public.ootd_catalog_refresh_jobs where state='queued' and attempts<2 order by created_at,product_id limit 1 for update skip locked;
 if not found then return null;end if;
 update public.ootd_catalog_refresh_jobs set state='generating',attempts=attempts+1,ticket=gen_random_uuid(),dispatched_at=now(),claimed_at=null where product_id=j.product_id returning * into j;
 select net.http_post(url:='https://iwpnvfoyjxhgaiegnaza.supabase.co/functions/v1/ootd-caption',headers:=jsonb_build_object('Content-Type','application/json','x-ootd-catalog-refresh-ticket',j.ticket::text),body:='{}'::jsonb,timeout_milliseconds:=90000) into req;
 return req;
end $$;
revoke all on function public.ootd_catalog_refresh_claim(uuid),public.ootd_catalog_refresh_finish(uuid,text,text,text),public.ootd_catalog_refresh_tick() from public,anon,authenticated;
grant execute on function public.ootd_catalog_refresh_claim(uuid),public.ootd_catalog_refresh_finish(uuid,text,text,text),public.ootd_catalog_refresh_tick() to service_role;
-- Schedule uses the existing trusted cron owner; one job at a time.
select cron.schedule('ootd-catalog-v2-refresh','* * * * *','select public.ootd_catalog_refresh_tick()');
