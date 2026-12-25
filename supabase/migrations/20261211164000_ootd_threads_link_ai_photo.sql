create function ootd_private.threads_ai_photo(target uuid) returns text language sql stable set search_path='' as $$
 select i.url from public.product_images i
 where i.product_id=target and i.alt like 'Visual AI:%' and i.url like target::text||'/%'
 and exists(select 1 from storage.objects o where o.bucket_id='fashion-images' and o.name=i.url)
 order by (select max(q.slot) from public.ootd_threads_queue q where q.product_id=target and q.state not in ('failed','cancelled') and i.url=any(q.media_paths)) nulls first,i.position,i.id
 limit 1
$$;
revoke all on function ootd_private.threads_ai_photo(uuid) from public,anon,authenticated;
grant execute on function ootd_private.threads_ai_photo(uuid) to service_role;

CREATE OR REPLACE FUNCTION public.ootd_threads_plan_tick()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare cfg public.ootd_threads_strategy%rowtype; planned record; p public.products%rowtype; sty text; j public.ootd_threads_queue%rowtype; t uuid; path text; local_now timestamp:=now() at time zone 'Asia/Jakarta';
begin
 if not pg_try_advisory_xact_lock(704481124::bigint) then return;end if;
 update public.ootd_threads_queue set state='failed',error_code='generation_window_expired',updated_at=now() where state='generating' and (slot<=now() or (generation_attempts>=2 and generation_started_at<now()-interval '5 minutes'));
 select * into cfg from public.ootd_threads_strategy where id;
 if not cfg.enabled or not exists(select 1 from public.ootd_threads_connection where id and state='valid' and expires_at>now()) then return;end if;
 for planned in select d.day::date as day,s.idx::integer as idx,(d.day::date+s.t::time) at time zone 'Asia/Jakarta' as slot from generate_series(date_trunc('day',local_now),date_trunc('day',local_now+interval '72 hours'),interval '1 day') d(day) cross join unnest(cfg.times) with ordinality s(t,idx) where (d.day::date+s.t::time)>local_now+interval '2 minutes' and (d.day::date+s.t::time)<=local_now+interval '72 hours' order by 3 loop
  if exists(select 1 from public.ootd_threads_queue where slot=planned.slot) then continue;end if;
  sty:=public.ootd_threads_style(planned.day,planned.idx,cardinality(cfg.times));
  if sty in ('soft','direct') then
   select pr.* into p from public.products pr where pr.status='active' and pr.deleted_at is null and pr.affiliate_url~'^https://' and ootd_private.threads_ai_photo(pr.id) is not null order by case when extract(isodow from planned.day) not in (1,4) then ootd_private.content_priority((select c.slug from public.categories c where c.id=pr.category_id),planned.day) else 0 end desc, (select max(q.slot) from public.ootd_threads_queue q where q.product_id=pr.id and q.state not in ('failed','cancelled')) nulls first,pr.created_at desc,pr.id limit 1;
   if not found then continue;end if;
   path:=ootd_private.threads_ai_photo(p.id);
   insert into public.ootd_threads_queue(slot,product_id,product_name,affiliate_url,caption,topic,content_kind,media_paths,state,source,style) values(planned.slot,p.id,p.name,p.affiliate_url,'Menyiapkan caption','OOTD Indonesia','photo',array[path],'generating','auto',sty) on conflict(slot) do nothing;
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

-- Remediate future automatic entries only when no work or provider attempt has started.
with eligible as (
 select q.id,ootd_private.threads_ai_photo(q.product_id) as path
 from public.ootd_threads_queue q
 where q.slot>now() and q.source='auto' and q.state in ('queued','generating')
 and coalesce(q.affiliate_url,'')<>'' and q.remote_id is null and q.ticket is null
 and q.publish_attempts=0 and q.video_prepare_attempts=0 and q.video_container_id is null
)
update public.ootd_threads_queue q set
 content_kind=case when e.path is null then q.content_kind else 'photo' end,
 media_paths=case when e.path is null then q.media_paths else array[e.path] end,
 state=case when e.path is null then 'failed' else q.state end,
 error_code=case when e.path is null then 'threads_ai_photo_required' else null end,
 updated_at=now()
from eligible e where q.id=e.id and q.state in ('queued','generating') and q.ticket is null
 and q.publish_attempts=0 and q.video_prepare_attempts=0 and q.video_container_id is null;
