-- Isolated Threads profile; retain legacy checkpoint bindings.
alter table public.ootd_social_media_jobs drop constraint ootd_social_media_jobs_purpose_check;
alter table public.ootd_social_media_jobs add constraint ootd_social_media_jobs_purpose_check check(purpose in ('feed','reels','threads_video'));
alter table public.ootd_threads_queue add column video_rendition_profile text not null default 'reels' check(video_rendition_profile in ('reels','threads_video'));
update public.ootd_threads_queue set video_rendition_profile='threads_video' where content_kind='reels' and video_container_id is null and state in ('queued','generating','failed') and remote_id is null;
alter table public.ootd_threads_queue alter column video_rendition_profile set default 'threads_video';
CREATE OR REPLACE FUNCTION ootd_private.social_media_refs(retain boolean)
 RETURNS TABLE(bucket text, path text, purpose text, slot timestamp with time zone)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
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
 union
 select distinct 'fashion-images'::text,
 case when coalesce(i.alt,'') like 'Visual AI:%' and cardinality(v.paths)=1 then v.paths[1] else x.path end,
 'feed'::text,q.slot
 from public.ootd_threads_queue q
 join public.products p on p.id=q.product_id and p.status='active' and p.deleted_at is null and p.affiliate_url=q.affiliate_url
 cross join lateral unnest(q.media_paths) x(path)
 left join public.product_images i on i.product_id=q.product_id and i.url=x.path
 cross join lateral (select public.ootd_cover_social_media(q.product_id,'photo') as paths) v
 where q.content_kind='photo'
 and ((q.state in ('generating','queued','preparing') and q.slot>=now()-interval '15 minutes' and q.slot<now()+interval '72 hours')
 or (q.state='failed' and q.error_code='social_rendition_pending' and q.remote_id is null and q.slot>now()-interval '24 hours')
 or (retain and (q.state in ('sending','uncertain') or (q.state='published' and q.updated_at>now()-interval '1 hour'))))
 and ((i.url is not null and coalesce(i.alt,'') not like 'Visual AI:%') or x.path=any(v.paths) or (coalesce(i.alt,'') like 'Visual AI:%' and cardinality(v.paths)=1))


 union
 select distinct 'product-videos'::text,x.path,q.video_rendition_profile,q.slot
 from public.ootd_threads_queue q
 join public.products p on p.id=q.product_id
 cross join lateral unnest(q.media_paths) x(path)
 where q.content_kind='reels' and (
  (p.status='active' and p.deleted_at is null and p.affiliate_url=q.affiliate_url
   and x.path=any(coalesce(nullif(p.video_paths,'{}'),case when p.video_path is null then '{}'::text[] else array[p.video_path] end))
   and ((q.state in ('generating','queued','preparing') and q.slot>=now()-interval '15 minutes' and q.slot<now()+interval '72 hours')
    or (q.state='failed' and q.error_code='social_rendition_pending' and q.remote_id is null and q.slot>now()-interval '24 hours')))
  or (retain and (q.state in ('sending','uncertain') or (q.state='published' and q.updated_at>now()-interval '1 hour')))
 )
 union
 -- Prepare a replacement for recent unresolved legacy videos without changing their publication state.
 select distinct 'product-videos'::text,x.path,'threads_video'::text,q.slot
 from public.ootd_threads_queue q join public.products p on p.id=q.product_id
 cross join lateral unnest(q.media_paths) x(path)
 where q.content_kind='reels' and q.video_rendition_profile='reels'
 and q.state in ('failed','uncertain') and q.updated_at>now()-interval '24 hours'
 and q.remote_id is null and p.status='active' and p.deleted_at is null
 and p.affiliate_url=q.affiliate_url
 and x.path=any(coalesce(nullif(p.video_paths,'{}'),case when p.video_path is null then '{}'::text[] else array[p.video_path] end))
$function$;
CREATE OR REPLACE FUNCTION public.ootd_social_media_finish(job uuid, claim uuid, code text DEFAULT NULL::text, output_bytes bigint DEFAULT NULL::bigint)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare j public.ootd_social_media_jobs%rowtype; destination text;
begin
 select * into j from public.ootd_social_media_jobs where id=job and lease=claim and state='working' and lease_until>now() for update;
 if not found then return false;end if;
 if code is not null then
  if code!~'^[a-z0-9_]{1,80}$' then return false;end if;
  update public.ootd_social_media_jobs set state=case when code in ('duration_invalid','source_invalid','media_limit','unsupported_source') or attempt>=3 then 'failed' else 'queued' end,error_code=code,lease=null,lease_until=null,updated_at=now() where id=job;return true;
 end if;
 destination:=j.id::text||'/'||claim::text||case when j.purpose in ('reels','threads_video') then '.mp4' else '.jpg' end;
 if output_bytes is null or output_bytes<=0 or output_bytes>12582912 or not exists(select 1 from storage.objects o where o.id=j.source_object and o.updated_at=j.source_version and o.bucket_id=j.source_bucket and o.name=j.source_path) or not exists(select 1 from storage.objects o where o.bucket_id='ootd-social-media' and o.name=destination and o.metadata->>'size'=output_bytes::text) then return false;end if;
 update public.ootd_social_media_jobs set state='ready',bytes=output_bytes,output_path=destination,error_code=null,lease=null,lease_until=null,updated_at=now() where id=job;
 return true;
end $function$;
CREATE OR REPLACE FUNCTION public.ootd_threads_tick()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare c public.ootd_threads_connection%rowtype; j public.ootd_threads_queue%rowtype; t uuid;
begin
 if not pg_try_advisory_xact_lock(704481123::bigint) then return;end if;
 update public.ootd_threads_queue set state='uncertain',error_code='send_outcome_unknown',updated_at=now() where state='sending' and updated_at<now()-interval '5 minutes';
 -- Only a durable checkpoint in the pre-send state can survive a lost worker.
 update public.ootd_threads_queue set state='queued',error_code='threads_container_processing',ticket=null,dispatched_at=null,updated_at=now()
 where state='preparing' and updated_at<now()-interval '5 minutes' and content_kind='reels' and video_container_id is not null and remote_id is null and slot>now()-interval '15 minutes';
 update public.ootd_threads_queue set state='failed',error_code='prepare_timeout',updated_at=now() where state='preparing' and updated_at<now()-interval '5 minutes';
 update public.ootd_threads_queue set state='failed',error_code='window_expired',updated_at=now() where state='queued' and slot<=now()-interval '15 minutes';
 select * into c from public.ootd_threads_connection where id for update;
 if c.state<>'valid' or c.expires_at<=now() then return;end if;
 if c.expires_at<now()+interval '7 days' and (c.refresh_dispatched_at is null or c.refresh_dispatched_at<now()-interval '12 hours') then
  t:=gen_random_uuid();update public.ootd_threads_connection set refresh_ticket=t,refresh_dispatched_at=now() where id;
  perform net.http_post(url:='https://iwpnvfoyjxhgaiegnaza.supabase.co/functions/v1/ootd-social',headers:=jsonb_build_object('Content-Type','application/json','x-ootd-threads-ticket',t::text),body:='{"action":"refresh"}'::jsonb,timeout_milliseconds:=90000);
 end if;
 if not c.enabled then return;end if;
 -- Retry only a known pre-send media failure inside the original dispatch window.
 update public.ootd_threads_queue q set state='queued',error_code=null,ticket=null,dispatched_at=null,updated_at=now()
 where q.state='failed' and q.error_code='social_rendition_pending' and q.remote_id is null and q.content_kind in ('photo','reels')
 and q.slot<=now() and q.slot>now()-interval '15 minutes' and q.updated_at<now()-interval '1 minute'
 and (q.source='manual' or exists(select 1 from public.ootd_threads_strategy s where s.id and s.enabled and q.slot>=s.enabled_since and to_char(q.slot at time zone 'Asia/Jakarta','HH24:MI')=any(s.times)))
 and exists(select 1 from public.products p where p.id=q.product_id and p.status='active' and p.deleted_at is null and p.affiliate_url=q.affiliate_url)
 and cardinality(q.media_paths)>0 and not exists(select 1 from unnest(q.media_paths) x(path) where public.ootd_social_media_resolve(case when q.content_kind='reels' then 'product-videos' else 'fashion-images' end,x.path,case when q.content_kind='reels' then q.video_rendition_profile else 'feed' end) is null);

 select * into j from public.ootd_threads_queue where state='queued' and slot<=now() and slot>now()-interval '15 minutes' and (dispatched_at is null or dispatched_at<now()-interval '3 minutes') order by slot limit 1 for update skip locked;
 if not found then return;end if;
 t:=gen_random_uuid();update public.ootd_threads_queue set ticket=t,dispatched_at=now() where id=j.id;
 perform net.http_post(url:='https://iwpnvfoyjxhgaiegnaza.supabase.co/functions/v1/ootd-social',headers:=jsonb_build_object('Content-Type','application/json','x-ootd-threads-ticket',t::text),body:='{"action":"publish"}'::jsonb,timeout_milliseconds:=120000);
end $function$
;

