-- Social renditions are separate from catalog media. A changed source object
-- invalidates the cached rendition without altering any product or draft path.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('ootd-social-media','ootd-social-media',false,12582912,array['image/jpeg','video/mp4']);
create table public.ootd_social_media_jobs(
 id uuid primary key default gen_random_uuid(),
 source_bucket text not null check(source_bucket in ('fashion-images','product-videos')),
 source_path text not null,
 source_object uuid not null,
 source_version timestamptz not null,
 purpose text not null check(purpose in ('feed','reels')),
 state text not null default 'queued' check(state in ('queued','working','ready','failed')),
 attempt integer not null default 0 check(attempt between 0 and 3),
 lease uuid,
 lease_until timestamptz,
 error_code text,
 bytes bigint,
 output_path text,
 updated_at timestamptz not null default now(),
 unique(source_object,source_version,purpose)
);
alter table public.ootd_social_media_jobs enable row level security;
revoke all on public.ootd_social_media_jobs from public,anon,authenticated;
grant select,insert,update on public.ootd_social_media_jobs to service_role;
create index ootd_social_media_jobs_due_idx on public.ootd_social_media_jobs(state,updated_at);
-- Select only current product media used by drafts, or active catalog sources.
-- Approved purpose-specific AI variants are included only for single feed photos.
create function public.ootd_social_media_claim() returns jsonb
language plpgsql security definer set search_path='' as $$
declare j public.ootd_social_media_jobs%rowtype; usage_bytes bigint;
begin
 if not pg_try_advisory_xact_lock(20261203,92) then return null;end if;
 select coalesce(sum(case when metadata->>'size'~'^[0-9]+$' then (metadata->>'size')::bigint else 0 end),0) into usage_bytes from storage.objects;
 if usage_bytes>=850000000 then return null;end if;
 update public.ootd_social_media_jobs set state=case when attempt>=3 then 'failed' else 'queued' end,error_code='lease_expired',lease=null,lease_until=null,updated_at=now()
 where state='working' and lease_until<now();
 with active_sources as (
  select 'product-videos'::text as bucket,v.path,'reels'::text as purpose from public.products p
  cross join lateral unnest(coalesce(nullif(p.video_paths,'{}'),case when p.video_path is not null then array[p.video_path] else '{}'::text[] end)) v(path)
  where p.status='active' and p.deleted_at is null
  union
  select 'fashion-images',i.url,'feed' from public.product_images i join public.products p on p.id=i.product_id
  where p.status='active' and p.deleted_at is null and coalesce(i.alt,'') not like 'Visual AI:%'
  union
  select 'fashion-images',v.path,'feed' from public.products p cross join lateral unnest(public.ootd_cover_social_media(p.id,'photo')) v(path)
  where p.status='active' and p.deleted_at is null
 )
 insert into public.ootd_social_media_jobs(source_bucket,source_path,source_object,source_version,purpose)
 select s.bucket,s.path,o.id,o.updated_at,s.purpose from active_sources s
 join storage.objects o on o.bucket_id=s.bucket and o.name=s.path
 where s.path~'^[a-f0-9-]{36}/[A-Za-z0-9_.-]{1,180}$' and o.updated_at is not null
 on conflict(source_object,source_version,purpose) do nothing;
 select m.* into j from public.ootd_social_media_jobs m
 join storage.objects o on o.id=m.source_object and o.updated_at=m.source_version and o.bucket_id=m.source_bucket and o.name=m.source_path
 where m.state='queued' and m.attempt<3 and (m.attempt=0 or m.updated_at<now()-interval '10 minutes')
 and exists(select 1 from public.products p where p.status='active' and p.deleted_at is null
 and (case when m.purpose='reels' then m.source_path=any(coalesce(nullif(p.video_paths,'{}'),case when p.video_path is not null then array[p.video_path] else '{}'::text[] end))
 else exists(select 1 from public.product_images i where i.product_id=p.id and i.url=m.source_path and coalesce(i.alt,'') not like 'Visual AI:%') or m.source_path=any(public.ootd_cover_social_media(p.id,'photo')) end))
 order by (case when exists(select 1 from public.ootd_social_queue q where q.state='draft' and q.slot>=now() and q.slot<now()+interval '24 hours' and m.source_path=any(q.media_paths)) then 0 when m.purpose='reels' then 1 else 2 end),m.updated_at,m.id
 limit 1 for update of m skip locked;
 if not found then return null;end if;
 update public.ootd_social_media_jobs set state='working',attempt=attempt+1,lease=gen_random_uuid(),lease_until=now()+interval '12 minutes',updated_at=now()
 where id=j.id returning * into j;
 return jsonb_build_object('id',j.id,'lease',j.lease,'bucket',j.source_bucket,'path',j.source_path,'purpose',j.purpose);
end $$;

create function public.ootd_social_media_finish(job uuid,claim uuid,code text default null,output_bytes bigint default null) returns boolean
language plpgsql security definer set search_path='' as $$
declare j public.ootd_social_media_jobs%rowtype; destination text;
begin
 select * into j from public.ootd_social_media_jobs where id=job and lease=claim and state='working' and lease_until>now() for update;
 if not found then return false;end if;
 if code is not null then
  if code!~'^[a-z0-9_]{1,80}$' then return false;end if;
  update public.ootd_social_media_jobs set state=case when code in ('duration_invalid','source_invalid','media_limit','unsupported_source') or attempt>=3 then 'failed' else 'queued' end,error_code=code,lease=null,lease_until=null,updated_at=now() where id=job;return true;
 end if;
 destination:=j.id::text||'/'||claim::text||case when j.purpose='reels' then '.mp4' else '.jpg' end;
 if output_bytes is null or output_bytes<=0 or output_bytes>12582912 or not exists(select 1 from storage.objects o where o.id=j.source_object and o.updated_at=j.source_version and o.bucket_id=j.source_bucket and o.name=j.source_path) or not exists(select 1 from storage.objects o where o.bucket_id='ootd-social-media' and o.name=destination and o.metadata->>'size'=output_bytes::text) then return false;end if;
 update public.ootd_social_media_jobs set state='ready',bytes=output_bytes,output_path=destination,error_code=null,lease=null,lease_until=null,updated_at=now() where id=job;
 return true;
end $$;

create function public.ootd_social_media_resolve(bucket text,path text,kind text) returns text language sql stable security definer set search_path='' as $$
 select j.output_path
 from public.ootd_social_media_jobs j
 join storage.objects o on o.id=j.source_object and o.updated_at=j.source_version and o.name=j.source_path and o.bucket_id=j.source_bucket
 where j.source_bucket=bucket and j.source_path=path and j.purpose=kind and j.state='ready'
 and exists(select 1 from storage.objects d where d.bucket_id='ootd-social-media' and d.name=j.output_path)
 limit 1
$$;
revoke all on function public.ootd_social_media_claim(),public.ootd_social_media_finish(uuid,uuid,text,bigint),public.ootd_social_media_resolve(text,text,text) from public,anon,authenticated;
grant execute on function public.ootd_social_media_claim(),public.ootd_social_media_finish(uuid,uuid,text,bigint),public.ootd_social_media_resolve(text,text,text) to service_role;
