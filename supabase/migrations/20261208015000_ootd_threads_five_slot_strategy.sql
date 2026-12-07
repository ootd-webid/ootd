-- Five-slot Threads strategy: two editorial, two media, one text affiliate.
-- Keep existing four-slot and three-slot behavior; never modify existing queue rows.
CREATE OR REPLACE FUNCTION public.ootd_threads_style(day date, idx integer, n integer)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
 select case when n=5 then
 case when idx=3 then 'soft'
 when idx in (2,5) then case when mod(day-date '2026-01-01'+idx,4)=0 then 'direct' else 'soft' end
 else (array['conversation','education','interaction'])[1+mod(day-date '2026-01-01'+idx,3)] end
 when n=4 then
 case when idx in (2,4) then case when mod(day-date '2026-01-01'+idx,4)=0 then 'direct' else 'soft' end
 else (array['conversation','education','interaction'])[1+mod(day-date '2026-01-01'+idx,3)] end
 when n=3 then
 case idx when 1 then case when mod(day-date '2026-01-01',10)<6 then 'conversation' else 'education' end
 when 2 then case when mod(day-date '2026-01-01',10)=9 then 'direct' else 'soft' end
 else (array['interaction','conversation','education','direct','conversation','interaction','education','conversation','interaction','direct'])[1+mod(day-date '2026-01-01',10)] end
 else (array['conversation','soft','education','conversation','soft','interaction','conversation','soft','education','direct'])[1+mod((day-date '2026-01-01')*n+idx-1,10)] end
$function$

;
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
   select pr.* into p from public.products pr where pr.status='active' and pr.deleted_at is null and pr.affiliate_url~'^https://' order by case when extract(isodow from planned.day) not in (1,4) then ootd_private.content_priority((select c.slug from public.categories c where c.id=pr.category_id),planned.day) else 0 end desc, (select max(q.slot) from public.ootd_threads_queue q where q.product_id=pr.id and q.state not in ('failed','cancelled')) nulls first,pr.created_at desc,pr.id limit 1;
   if not found then continue;end if;
   path:=null;kind:='text';
   if not (cardinality(cfg.times)=5 and planned.idx=3) then
   -- Prefer the dedicated AI social cover, then a current ready original photo.
   select v into path from unnest(coalesce(public.ootd_cover_social_media(p.id,'photo'),array[]::text[])) v where exists(select 1 from storage.objects o where o.bucket_id='fashion-images' and o.name=v) order by (public.ootd_social_media_resolve('fashion-images',v,'feed') is not null) desc limit 1;
   if path is null then select i.url into path from public.product_images i where i.product_id=p.id and coalesce(i.alt,'') not like 'Visual AI:%' and exists(select 1 from storage.objects o where o.bucket_id='fashion-images' and o.name=i.url) order by (public.ootd_social_media_resolve('fashion-images',i.url,'feed') is not null) desc,i.position,i.id limit 1;end if;
   if path is not null then kind:='photo';end if;
   -- Alternate eligible video and photo posts; unavailable videos keep the selected photo.
   photo_path:=path;
   if mod(get_byte(decode(md5(planned.slot::text),'hex'),0),2)=0 then
    select v into path from unnest(coalesce(nullif(p.video_paths,'{}'),case when p.video_path is null then '{}'::text[] else array[p.video_path] end)) x(v)
    where exists(select 1 from storage.objects o where o.bucket_id='product-videos' and o.name=v)
    and not exists(select 1 from public.ootd_threads_queue q where q.slot>planned.slot-interval '6 hours' and q.slot<planned.slot and q.state not in ('failed','cancelled') and v=any(q.media_paths))
    order by (select max(q.slot) from public.ootd_threads_queue q where q.slot<planned.slot and q.state not in ('failed','cancelled') and v=any(q.media_paths)) asc nulls first,md5(v||planned.slot::text) limit 1;
    if found then kind:='reels';
    else path:=photo_path;
    end if;
   end if;
   end if; -- Fifth-slot strategy reserves ordinal 3 for text plus affiliate link.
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
