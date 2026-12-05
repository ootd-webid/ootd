-- Production hotfix: prepare Threads media with the same rolling buffer as Meta.
-- Replace only existing functions; their security and execution grants are preserved.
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

$function$;

CREATE OR REPLACE FUNCTION public.ootd_threads_plan_tick()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare cfg public.ootd_threads_strategy%rowtype; planned record; p public.products%rowtype; sty text; j public.ootd_threads_queue%rowtype; t uuid; path text; kind text; local_now timestamp:=now() at time zone 'Asia/Jakarta';
begin
 if not pg_try_advisory_xact_lock(704481124::bigint) then return;end if;
 update public.ootd_threads_queue set state='failed',error_code='generation_window_expired',updated_at=now() where state='generating' and (slot<=now() or (generation_attempts>=2 and generation_started_at<now()-interval '5 minutes'));
 select * into cfg from public.ootd_threads_strategy where id;
 if not cfg.enabled or not exists(select 1 from public.ootd_threads_connection where id and state='valid' and expires_at>now()) then return;end if;
 for planned in select d.day::date as day,s.idx::integer as idx,(d.day::date+s.t::time) at time zone 'Asia/Jakarta' as slot from generate_series(date_trunc('day',local_now),date_trunc('day',local_now+interval '72 hours'),interval '1 day') d(day) cross join unnest(cfg.times) with ordinality s(t,idx) where (d.day::date+s.t::time)>local_now+interval '2 minutes' and (d.day::date+s.t::time)<=local_now+interval '72 hours' order by 3 loop
  if exists(select 1 from public.ootd_threads_queue where slot=planned.slot) then continue;end if;
  sty:=public.ootd_threads_style(planned.day,planned.idx,cardinality(cfg.times));
  if sty in ('soft','direct') then
   select pr.* into p from public.products pr where pr.status='active' and pr.deleted_at is null and pr.affiliate_url~'^https://' order by case when extract(isodow from planned.day) not in (1,4) then ootd_private.content_priority((select c.slug from public.categories c where c.id=pr.category_id),planned.day) else 0 end desc, (select max(q.slot) from public.ootd_threads_queue q where q.product_id=pr.id and q.state not in ('failed','cancelled')) nulls first,pr.created_at desc,pr.id limit 1;
   if not found then continue;end if;
   path:=null;kind:='text';
   -- Prefer the dedicated AI social cover, then a current ready original photo.
   select v into path from unnest(coalesce(public.ootd_cover_social_media(p.id,'photo'),array[]::text[])) v where exists(select 1 from storage.objects o where o.bucket_id='fashion-images' and o.name=v) order by (public.ootd_social_media_resolve('fashion-images',v,'feed') is not null) desc limit 1;
   if path is null then select i.url into path from public.product_images i where i.product_id=p.id and coalesce(i.alt,'') not like 'Visual AI:%' and exists(select 1 from storage.objects o where o.bucket_id='fashion-images' and o.name=i.url) order by (public.ootd_social_media_resolve('fashion-images',i.url,'feed') is not null) desc,i.position,i.id limit 1;end if;
   if path is not null then kind:='photo';end if;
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
 where q.state='failed' and q.error_code='social_rendition_pending' and q.remote_id is null and q.content_kind='photo'
 and q.slot<=now() and q.slot>now()-interval '15 minutes' and q.updated_at<now()-interval '1 minute'
 and (q.source='manual' or exists(select 1 from public.ootd_threads_strategy s where s.id and s.enabled and q.slot>=s.enabled_since and to_char(q.slot at time zone 'Asia/Jakarta','HH24:MI')=any(s.times)))
 and exists(select 1 from public.products p where p.id=q.product_id and p.status='active' and p.deleted_at is null and p.affiliate_url=q.affiliate_url)
 and cardinality(q.media_paths)>0 and not exists(select 1 from unnest(q.media_paths) x(path) where public.ootd_social_media_resolve('fashion-images',x.path,'feed') is null);

 select * into j from public.ootd_threads_queue where state='queued' and slot<=now() and slot>now()-interval '15 minutes' and (dispatched_at is null or dispatched_at<now()-interval '3 minutes') order by slot limit 1 for update skip locked;
 if not found then return;end if;
 t:=gen_random_uuid();update public.ootd_threads_queue set ticket=t,dispatched_at=now() where id=j.id;
 perform net.http_post(url:='https://iwpnvfoyjxhgaiegnaza.supabase.co/functions/v1/ootd-social',headers:=jsonb_build_object('Content-Type','application/json','x-ootd-threads-ticket',t::text),body:='{"action":"publish"}'::jsonb,timeout_milliseconds:=120000);
end $function$;
