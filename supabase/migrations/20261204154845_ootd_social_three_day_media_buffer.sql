CREATE OR REPLACE FUNCTION ootd_private.social_prepare_window(start_local timestamp without time zone)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare cfg public.ootd_social_settings%rowtype; planned timestamp;
begin
 if not pg_try_advisory_xact_lock(704481122::bigint) then return;end if;
 select * into cfg from public.ootd_social_settings where id=true;
 if not cfg.enabled then return;end if;
 for planned in
  select distinct d.day::date+(t.time)::time
  from generate_series(date_trunc('day',start_local),date_trunc('day',start_local+interval '72 hours'),interval '1 day') d(day)
  cross join lateral (
   select v as time from unnest(cfg.times) v where cfg.calendar is null and extract(isodow from d.day)::integer=any(cfg.days)
   union all
   select s.value->>'time' from jsonb_array_elements(coalesce(cfg.calendar->'dates'->to_char(d.day,'YYYY-MM-DD'),cfg.calendar->'weekly'->extract(isodow from d.day)::text,'[]'::jsonb)) s where cfg.calendar is not null
  ) t
  where t.time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' and d.day::date+t.time::time>=start_local and d.day::date+t.time::time<start_local+interval '72 hours'
  order by 1
 loop
  perform ootd_private.social_schedule_minute(planned);
 end loop;
end $function$
;

-- Prepare only media referenced by the next 72 hours of drafts or outstanding publications.
-- The wider retention set protects signed URLs, retries, and any uncertain remote operation.
create function ootd_private.social_media_refs(retain boolean)
returns table(bucket text,path text,purpose text,slot timestamptz)
language sql stable security invoker set search_path='' as $$
 select distinct case when q.content_kind='reels' then 'product-videos' else 'fashion-images' end,
 case when q.content_kind='photo' and coalesce(i.alt,'') like 'Visual AI:%'
      then case when cardinality(v.paths)=1 then v.paths[1] else x.path end else x.path end,
 case when q.content_kind='reels' then 'reels' else 'feed' end,q.slot
 from public.ootd_social_queue q
 join public.products p on p.id=q.product_id
 left join public.ootd_social_publications pub on pub.queue_id=q.id
 cross join lateral unnest(q.media_paths) x(path)
 left join public.product_images i on i.product_id=q.product_id and i.url=x.path
 cross join lateral (select public.ootd_cover_social_media(q.product_id,q.content_kind) as paths) v
 where q.content_kind in ('reels','photo','multi','stories')
 and (
  (q.state='draft' and q.archived_at is null and p.status='active' and p.deleted_at is null
   and q.slot>=now()-interval '15 minutes' and q.slot<now()+interval '72 hours'
   and (pub.state is null or pub.state in ('queued','preparing','retry','sending','submitted')))
  or pub.state in ('queued','preparing','retry','sending','submitted','uncertain')
  or (retain and (
   (pub.state='published' and coalesce(pub.published_at,pub.updated_at)>now()-interval '1 hour')
   or (pub.state='failed' and pub.updated_at>now()-interval '24 hours')
   or (pub.state is null and q.state='draft' and q.archived_at is null and q.slot<now() and q.slot>now()-interval '24 hours')
  ))
 )
 and (
  (q.content_kind='reels' and x.path=any(coalesce(nullif(p.video_paths,'{}'),case when p.video_path is null then '{}'::text[] else array[p.video_path] end)))
  or (q.content_kind<>'reels' and (i.url is not null or x.path=any(v.paths)))
  or (retain and pub.state in ('queued','preparing','retry','sending','submitted','uncertain','published','failed'))
 )
$$;
revoke all on function ootd_private.social_media_refs(boolean) from public,anon,authenticated,service_role;

create or replace function public.ootd_social_media_claim() returns jsonb
language plpgsql security definer set search_path='' as $$
declare j public.ootd_social_media_jobs%rowtype; usage_bytes bigint;
begin
 if not pg_try_advisory_xact_lock(20261203,92) then return null;end if;
 select coalesce(sum(case when metadata->>'size'~'^[0-9]+$' then (metadata->>'size')::bigint else 0 end),0) into usage_bytes from storage.objects;
 if usage_bytes>=850000000 then return null;end if;
 update public.ootd_social_media_jobs set state=case when attempt>=3 then 'failed' else 'queued' end,error_code='lease_expired',lease=null,lease_until=null,updated_at=now()
 where state='working' and lease_until<now();
 with required as (select distinct bucket,path,purpose from ootd_private.social_media_refs(false))
 insert into public.ootd_social_media_jobs(source_bucket,source_path,source_object,source_version,purpose)
 select s.bucket,s.path,o.id,o.updated_at,s.purpose from required s
 join storage.objects o on o.bucket_id=s.bucket and o.name=s.path
 where s.path~'^[a-f0-9-]{36}/[A-Za-z0-9_.-]{1,180}$' and o.updated_at is not null
 on conflict(source_object,source_version,purpose) do nothing;
 -- Repair missing cache entries without creating another source revision.
 update public.ootd_social_media_jobs m set state='queued',attempt=0,output_path=null,bytes=null,error_code=null,updated_at=now()
 where m.state='ready' and not exists(select 1 from storage.objects o where o.bucket_id='ootd-social-media' and o.name=m.output_path)
 and exists(select 1 from ootd_private.social_media_refs(false) r where r.bucket=m.source_bucket and r.path=m.source_path and r.purpose=m.purpose);
 select m.* into j from public.ootd_social_media_jobs m
 join storage.objects o on o.id=m.source_object and o.updated_at=m.source_version and o.bucket_id=m.source_bucket and o.name=m.source_path
 join (select bucket,path,purpose,min(slot) as first_slot from ootd_private.social_media_refs(false) group by 1,2,3) r
 on r.bucket=m.source_bucket and r.path=m.source_path and r.purpose=m.purpose
 where m.state='queued' and m.attempt<3 and (m.attempt=0 or m.updated_at<now()-interval '10 minutes')
 order by r.first_slot,m.updated_at,m.id limit 1 for update of m skip locked;
 if not found then return null;end if;
 update public.ootd_social_media_jobs set state='working',attempt=attempt+1,lease=gen_random_uuid(),lease_until=now()+interval '12 minutes',updated_at=now()
 where id=j.id returning * into j;
 return jsonb_build_object('id',j.id,'lease',j.lease,'bucket',j.source_bucket,'path',j.source_path,'purpose',j.purpose);
end $$;

-- Select one bounded batch. Detach cache references before physical deletion;
-- unique lease paths prevent a later conversion from recreating a removed path.
-- Failed deletes are safe to retry as unreferenced objects, after the grace window.
create function public.ootd_social_media_cleanup_claim() returns jsonb
language plpgsql security definer set search_path='' as $$
declare paths text[];
begin
 if not pg_try_advisory_xact_lock(704481122::bigint) then return '[]'::jsonb;end if;
 if not pg_try_advisory_xact_lock(20261203,92) then return '[]'::jsonb;end if;
 with retained as (select distinct bucket,path,purpose from ootd_private.social_media_refs(true)),
 candidates as (
  select o.name
  from storage.objects o
  left join public.ootd_social_media_jobs j on j.output_path=o.name
  where o.bucket_id='ootd-social-media'
  and o.name~'^[a-f0-9-]{36}/[a-f0-9-]{36}[.](mp4|jpg)$'
  and (
   (j.id is not null and j.state='ready' and j.updated_at<now()-interval '1 hour'
    and not exists(select 1 from retained r where r.bucket=j.source_bucket and r.path=j.source_path and r.purpose=j.purpose))
   or (j.id is null and o.updated_at<now()-interval '24 hours'
    and not exists(select 1 from public.ootd_social_media_jobs active
      where active.id::text=split_part(o.name,'/',1) and active.state='working'))
  )
  and not exists(select 1 from public.ootd_social_publications pub
    where ('/storage/v1/object/sign/ootd-social-media/'||o.name)=any(string_to_array(pub.instagram_container_asset,','))
    and (pub.state in ('queued','preparing','retry','sending','submitted','uncertain')
      or (pub.state='published' and coalesce(pub.published_at,pub.updated_at)>now()-interval '1 hour')
      or (pub.state='failed' and pub.updated_at>now()-interval '24 hours')))
  order by o.updated_at,o.name limit 100
 )
 select coalesce(array_agg(name),'{}'::text[]) into paths from candidates;
 update public.ootd_social_media_jobs set state='queued',attempt=0,output_path=null,bytes=null,error_code=null,lease=null,lease_until=null,updated_at=now()
 where output_path=any(paths) and state='ready';
 return to_jsonb(paths);
end $$;
revoke all on function public.ootd_social_media_cleanup_claim() from public,anon,authenticated;
grant execute on function public.ootd_social_media_cleanup_claim() to service_role;
-- Prepare the rolling window now; existing receipts and historical draft rows remain untouched.
select ootd_private.social_prepare_window(date_trunc('minute',now() at time zone 'Asia/Jakarta'));

