alter table public.ootd_cover_jobs
 add column secondary_id uuid unique,
 add column secondary_source_id uuid,
 add constraint ootd_cover_secondary_pair check (
  (secondary_id is null and secondary_source_id is null)
  or (purpose='catalog_cover' and secondary_id is not null and secondary_source_id is not null and secondary_source_id<>source_id)
 );

CREATE OR REPLACE FUNCTION public.ootd_cover_enqueue(target uuid, job uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare v timestamptz; ids uuid[]; first_id uuid; ai_count integer;
begin
 select updated_at into v from public.products where id=target and deleted_at is null and status='active' for update;
 if not found then raise exception 'product_unavailable';end if;
 select array_agg(i.id order by i.position,i.id),count(*) filter(where exists(select 1 from public.ootd_cover_jobs j where (j.id=i.id or j.secondary_id=i.id) and j.product_id=target and j.state='published'))
 into ids,ai_count from public.product_images i where i.product_id=target;
 select i.id into first_id from public.product_images i where i.product_id=target and not exists(select 1 from public.ootd_cover_jobs j where (j.id=i.id or j.secondary_id=i.id) and j.product_id=target and j.state='published') and coalesce(i.alt,'') not like 'Visual AI:%' order by i.position,i.id limit 1;
 if first_id is null or cardinality(ids)-ai_count>=60 or ai_count>2 then raise exception 'gallery_unavailable';end if;
 insert into public.ootd_cover_jobs(id,product_id,product_version,original_ids,source_id) values(job,target,v,ids,first_id);
 return job;
end $function$;

CREATE OR REPLACE FUNCTION public.ootd_cover_apply_catalog(job uuid)
 RETURNS text
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare j public.ootd_cover_jobs%rowtype;p public.products%rowtype;ids uuid[];originals uuid[];prefix text;alternate_prefix text;target uuid;cfg public.ootd_cover_settings%rowtype;
begin
 select product_id into target from public.ootd_cover_jobs where id=job;
 if not found then return 'not_found';end if;
 select * into cfg from public.ootd_cover_settings where id for share;
 select * into p from public.products where id=target for update;
 select * into j from public.ootd_cover_jobs where id=job for update;
 if not found then return 'not_found';end if;
 if j.state='published' then return 'published';end if;
 if j.state<>'ready' or j.fidelity is distinct from 'pass' then return 'not_ready';end if;
 if j.automatic and (not cfg.enabled or cfg.enabled_since is null or j.created_at<cfg.enabled_since) then return 'automation_disabled';end if;
 if p.id is null or p.deleted_at is not null or p.status<>'active' or p.updated_at is distinct from j.product_version then return 'stale';end if;
 select array_agg(id order by position,id) into ids from public.product_images where product_id=p.id;
 select array_agg(i.id order by i.position,i.id) into originals from public.product_images i where i.product_id=p.id and not exists(select 1 from public.ootd_cover_jobs old where (old.id=i.id or old.secondary_id=i.id) and old.product_id=p.id and old.state='published');
 if ids is distinct from j.original_ids or coalesce(cardinality(originals),0) not between 1 and (case when j.secondary_id is null then 59 else 58 end) then return 'stale';end if;
 prefix:=p.id::text||'/'||j.id::text;
 if (select count(*) from storage.objects where bucket_id='fashion-images' and name in (prefix||'-1080.webp',prefix||'-360.webp'))<>2 then return 'missing_media';end if;
 if j.secondary_id is not null then
  if not(j.secondary_source_id=any(originals)) or j.secondary_source_id=j.source_id then return 'stale';end if;
  alternate_prefix:=p.id::text||'/'||j.secondary_id::text;
  if (select count(*) from storage.objects where bucket_id='fashion-images' and name in (alternate_prefix||'-1080.webp',alternate_prefix||'-360.webp'))<>2 then return 'missing_media';end if;
 end if;
 set constraints public.product_images_unique_slot deferred;
 delete from public.product_images i where i.product_id=p.id and not(i.id=any(originals));
 update public.product_images i set position=o.n+case when j.secondary_id is null then 0 else 1 end from unnest(originals) with ordinality o(id,n) where i.product_id=p.id and i.id=o.id;
 insert into public.product_images(id,product_id,url,alt,position) values(j.id,p.id,prefix||'-1080.webp',(case when j.verification_result->>'lookbook'='true' then 'Visual AI: Lookbook · ' else 'Visual AI: ' end)||p.name,0);
 if j.secondary_id is not null then
  insert into public.product_images(id,product_id,url,alt,position)
  values(j.secondary_id,p.id,alternate_prefix||'-1080.webp','Visual AI: Lookbook · '||p.name,1);
 end if;
 update public.products set updated_at=now() where id=p.id;
 update public.ootd_cover_jobs set state='published',updated_at=now() where id=j.id;
 return 'published';
end $function$;

create or replace function public.ootd_cover_restore(target uuid) returns text language plpgsql security invoker set search_path='' as $$
declare ids uuid[];removed integer;
begin
 perform 1 from public.products where id=target and deleted_at is null for update;
 if not found then return 'not_found';end if;
 if exists(select 1 from public.ootd_cover_jobs where product_id=target and state in ('queued','generating','generated','processing','ready')) then return 'busy';end if;
 select array_agg(i.id order by i.position,i.id) into ids from public.product_images i where i.product_id=target and not exists(select 1 from public.ootd_cover_jobs j where (j.id=i.id or j.secondary_id=i.id) and j.product_id=target and j.state='published');
 if coalesce(cardinality(ids),0)=0 then return 'no_original';end if;
 set constraints public.product_images_unique_slot deferred;
 delete from public.product_images i where i.product_id=target and not(i.id=any(ids));
 get diagnostics removed=row_count;
 if removed=0 then return 'unchanged';end if;
 update public.product_images i set position=o.n-1 from unnest(ids) with ordinality o(id,n) where i.product_id=target and i.id=o.id;
 update public.products set updated_at=now() where id=target;
 return 'restored';
end $$;

-- Choose the least recently queued or used current lookbook photo for this product.
create function public.ootd_threads_lookbook_photo(target uuid) returns text
language sql stable security invoker set search_path='' as $$
 select i.url from public.product_images i
 where i.product_id=target and i.alt like 'Visual AI: Lookbook · %'
 and exists(select 1 from storage.objects o where o.bucket_id='fashion-images' and o.name=i.url)
 order by (select max(q.slot) from public.ootd_threads_queue q
   where q.product_id=target and q.state not in ('failed','cancelled') and i.url=any(q.media_paths)) nulls first,
  i.position,i.id
 limit 1
$$;
revoke all on function public.ootd_threads_lookbook_photo(uuid) from public,anon,authenticated;
grant execute on function public.ootd_threads_lookbook_photo(uuid) to service_role;

CREATE OR REPLACE FUNCTION public.ootd_threads_plan_tick()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare cfg public.ootd_threads_strategy%rowtype; planned record; p public.products%rowtype; sty text; j public.ootd_threads_queue%rowtype; t uuid; path text; photo_path text; kind text; local_now timestamp:=now() at time zone 'Asia/Jakarta';
begin
 if not pg_try_advisory_xact_lock(704481124::bigint) then return;end if;
 update public.ootd_threads_queue set state='failed',error_code='generation_window_expired',updated_at=now() where state='generating' and (slot<=now() or (generation_attempts>=2 and generation_started_at<now()-interval '5 minutes'));
 select * into cfg from public.ootd_threads_strategy where id;
 if not cfg.enabled or not exists(select 1 from public.ootd_threads_connection where id and state='valid' and expires_at>now()) then return;end if;
 for planned in select d.day::date as day,s.idx::integer as idx,(d.day::date+s.t::time) at time zone 'Asia/Jakarta' as slot from generate_series(date_trunc('day',local_now),date_trunc('day',local_now+interval '72 hours'),interval '1 day') d(day) cross join unnest(cfg.times) with ordinality s(t,idx) where (d.day::date+s.t::time)>local_now+interval '2 minutes' and (d.day::date+s.t::time)<=local_now+interval '72 hours' order by 3 loop
  if exists(select 1 from public.ootd_threads_queue where slot=planned.slot) then continue;end if;
  sty:=public.ootd_threads_style(planned.day,planned.idx,cardinality(cfg.times));
  if sty in ('soft','direct') then
   select pr.* into p from public.products pr where pr.status='active' and pr.deleted_at is null and pr.affiliate_url~'^https://' and public.ootd_threads_lookbook_photo(pr.id) is not null order by case when extract(isodow from planned.day) not in (1,4) then ootd_private.content_priority((select c.slug from public.categories c where c.id=pr.category_id),planned.day) else 0 end desc, (select max(q.slot) from public.ootd_threads_queue q where q.product_id=pr.id and q.state not in ('failed','cancelled')) nulls first,pr.created_at desc,pr.id limit 1;
   if not found then continue;end if;
   path:=public.ootd_threads_lookbook_photo(p.id);
   if path is null then continue;end if;
   kind:='photo';
   insert into public.ootd_threads_queue(slot,product_id,product_name,affiliate_url,caption,topic,content_kind,media_paths,state,source,style) values(planned.slot,p.id,p.name,p.affiliate_url,'Menyiapkan caption','OOTD Indonesia',kind,case when path is null then array[]::text[] else array[path] end,'generating','auto',sty) on conflict(slot) do nothing;
  else
   insert into public.ootd_threads_queue(slot,product_name,affiliate_url,caption,topic,content_kind,state,source,style) values(planned.slot,'Inspirasi fashion','','Menyiapkan caption','OOTD Indonesia','text','generating','auto',sty) on conflict(slot) do nothing;
  end if;
 end loop;
 select * into j from public.ootd_threads_queue where state='generating' and source='auto' and generation_attempts<2 and slot>now() and (dispatched_at is null or dispatched_at<now()-interval '5 minutes') order by slot limit 1 for update skip locked;
 if not found then return;end if;
 t:=gen_random_uuid();
 update public.ootd_threads_queue set ticket=t,dispatched_at=now(),generation_started_at=null,generation_attempts=generation_attempts+1,updated_at=now() where id=j.id;
 perform net.http_post(url:='https://iwpnvfoyjxhgaiegnaza.supabase.co/functions/v1/ootd-caption',headers:=jsonb_build_object('Content-Type','application/json','x-ootd-threads-generation-ticket',t::text),body:='{}'::jsonb,timeout_milliseconds:=90000);
end $function$
;
CREATE OR REPLACE FUNCTION public.ootd_threads_begin(run_ticket uuid, expected bigint)
 RETURNS boolean
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
 perform 1 from public.ootd_threads_connection where id and enabled and state='valid' and expires_at>now() and revision=expected for update;
 if not found then return false;end if;
 update public.ootd_threads_queue q set state='sending',updated_at=now() where ticket=run_ticket and state='preparing' and q.content_kind<>'reels' and coalesce(q.recovery_slot,q.slot)<=now() and coalesce(q.recovery_slot,q.slot)>now()-interval '15 minutes'
 and (q.source='manual' or exists(select 1 from public.ootd_threads_strategy s where s.id and s.enabled and q.slot>=s.enabled_since and to_char(q.slot at time zone 'Asia/Jakarta','HH24:MI')=any(s.times)))
 and ((q.source='auto' and q.style in ('conversation','education','interaction') and q.product_id is null and q.affiliate_url='' and q.content_kind='text' and cardinality(q.media_paths)=0 and q.caption!~*'(https?://|www\.|#afiliasi)') or (q.content_kind='photo' and cardinality(q.media_paths)=1 and exists(
  select 1 from public.products p join public.product_images i on i.product_id=p.id
  where p.id=q.product_id and p.status='active' and p.deleted_at is null and p.affiliate_url=q.affiliate_url
   and i.url=q.media_paths[1] and i.alt like 'Visual AI: Lookbook · %')));
 return found;
end $function$
;

-- Only rebind future work which has never been dispatched.
do $$
declare q record; photo text;
begin
 perform pg_advisory_xact_lock(704481123::bigint);
 perform pg_advisory_xact_lock(704481124::bigint);
 for q in select id,product_id from public.ootd_threads_queue
   where product_id is not null and affiliate_url<>'' and state in ('queued','generating')
    and slot>now() and ticket is null and remote_id is null and publish_attempts=0
    and video_prepare_attempts=0 and video_container_id is null order by slot for update
 loop
  photo:=public.ootd_threads_lookbook_photo(q.product_id);
  if photo is null then
   update public.ootd_threads_queue set state='failed',error_code='threads_lookbook_required',updated_at=now() where id=q.id;
  else
   update public.ootd_threads_queue set content_kind='photo',media_paths=array[photo],updated_at=now() where id=q.id;
  end if;
 end loop;
end $$;

CREATE OR REPLACE FUNCTION ootd_private.social_media_refs(retain boolean)
 RETURNS TABLE(bucket text, path text, purpose text, slot timestamp with time zone)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select distinct case when q.content_kind='reels' then 'product-videos' else 'fashion-images' end,
 case when q.content_kind='photo' and coalesce(i.alt,'') like 'Visual AI:%' and coalesce(i.alt,'') not like 'Visual AI: Lookbook · %'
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
 case when coalesce(i.alt,'') like 'Visual AI:%' and coalesce(i.alt,'') not like 'Visual AI: Lookbook · %' and cardinality(v.paths)=1 then v.paths[1] else x.path end,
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
 and ((i.url is not null and (coalesce(i.alt,'') not like 'Visual AI:%' or i.alt like 'Visual AI: Lookbook · %')) or x.path=any(v.paths) or (coalesce(i.alt,'') like 'Visual AI:%' and coalesce(i.alt,'') not like 'Visual AI: Lookbook · %' and cardinality(v.paths)=1))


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

-- The scheduler keeps its current caption, video and cooldown policy.
do $$
declare
 definition text:=pg_get_functiondef('ootd_private.social_schedule_minute(timestamp without time zone)'::regprocedure);
 old_photos text:=$old$select coalesce(array_agg(i.url order by i.position,i.id),'{}') into photos from public.product_images i where i.product_id=picked.id and i.url is not null and not exists(select 1 from public.ootd_social_queue q where split_part(q.platform,'_',1)=channel and i.url=any(q.media_paths));$old$;
 new_photos text:=$new$select coalesce(array_agg(i.url order by last_use.slot asc nulls first,i.position,i.id),'{}') into photos
    from public.product_images i
    left join lateral (select max(q.slot) as slot from public.ootd_social_queue q
     where q.product_id=picked.id and split_part(q.platform,'_',1)=channel and q.state<>'deleted'
      and q.archived_at is null and i.url=any(q.media_paths)) last_use on true
    where i.product_id=picked.id and i.alt like 'Visual AI: Lookbook · %'
     and exists(select 1 from storage.objects o where o.bucket_id='fashion-images' and o.name=i.url);$new$;
begin
 if position(old_photos in definition)=0 then raise exception 'Unexpected social photo scheduler definition';end if;
 definition:=replace(definition,old_photos,new_photos);
 definition:=replace(definition,$old$when cardinality(photos)>1 then 'multi' when cardinality(photos)>0 then 'photo'$old$,$new$when cardinality(photos)>0 then 'photo'$new$);
 execute definition;
end $$;
