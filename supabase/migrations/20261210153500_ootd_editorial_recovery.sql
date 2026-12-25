-- Stage descriptions during media waits, but never change product timestamps while draft snapshots are live.
CREATE OR REPLACE FUNCTION public.ootd_catalog_refresh_tick()
 RETURNS bigint
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare j public.ootd_catalog_refresh_jobs%rowtype; req bigint;
begin
 if not pg_try_advisory_xact_lock(704481148::bigint) then return null;end if;
 update public.ootd_catalog_refresh_jobs r set state='cancelled',ticket=null,reason='source_changed',finished_at=now()
 where r.state in ('queued','generating','candidate') and not exists(select 1 from public.products p where p.id=r.product_id and p.status='active' and p.deleted_at is null and p.updated_at=r.source_updated_at and p.name=r.source_name and coalesce(p.note,'')=r.source_note);
 update public.ootd_catalog_refresh_jobs set state=case when attempts<2 then 'queued' else 'failed' end,ticket=null,claimed_at=null,reason='generation_timeout',finished_at=case when attempts>=2 then now() end where state='generating' and dispatched_at<now()-interval '5 minutes';
 -- Wait for the draft snapshot batch before changing product timestamps.
 if exists(select 1 from public.ootd_draft_refresh_jobs where state='generating') or exists(select 1 from public.ootd_scheduled_caption_jobs where state='generating') then return null;end if;
 select * into j from public.ootd_catalog_refresh_jobs where state='candidate'
 and not exists(select 1 from public.ootd_draft_refresh_jobs where engine_version in ('2.0','2.1') and state in ('queued','generating','candidate')) order by created_at,product_id limit 1 for update skip locked;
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
end $function$
;
