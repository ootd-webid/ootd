-- P2.4: rank eligible catalog products for new Threads slots only.
-- Count reserved future posts as well as existing attempts/receipts. No hard
-- exclusion based on reuse: a small catalog still needs a valid product.
create function ootd_private.threads_rotation_product(target_slot timestamptz)
returns uuid language sql stable security invoker set search_path='' as $select$
 with candidates as materialized (
  select pr.id,pr.category_id,pr.created_at,c.slug
  from public.products pr left join public.categories c on c.id=pr.category_id
  where target_slot is not null and pr.status='active' and pr.deleted_at is null
   and pr.affiliate_url~'^https://' and ootd_private.threads_ai_photo(pr.id) is not null
 ), exposure as materialized (
  select q.product_id,p.category_id,q.slot
  from public.ootd_threads_queue q join public.products p on p.id=q.product_id
  where q.state not in ('failed','cancelled') and q.slot<>target_slot
   and q.slot>=target_slot-interval '14 days' and q.slot<=target_slot+interval '72 hours'
 ), ranked as (
  select c.*,
   (select count(*) from exposure e where e.product_id=c.id and (e.slot at time zone 'Asia/Jakarta')::date=(target_slot at time zone 'Asia/Jakarta')::date) as same_day,
   (select count(*) from exposure e where e.product_id=c.id and e.slot between target_slot-interval '72 hours' and target_slot+interval '72 hours') as recent_product,
   (select count(*) from exposure e where e.category_id=c.category_id and (e.slot at time zone 'Asia/Jakarta')::date=(target_slot at time zone 'Asia/Jakarta')::date) as same_category,
   case when extract(isodow from target_slot at time zone 'Asia/Jakarta') not in (1,4)
     then ootd_private.content_priority(c.slug,(target_slot at time zone 'Asia/Jakarta')::date) else 0 end as seasonal,
   (select max(e.slot) from exposure e where e.product_id=c.id) as last_exposure
  from candidates c
 )
 select id from ranked
 order by same_day,recent_product,same_category,seasonal desc,last_exposure nulls first,created_at desc,id
 limit 1
$select$;
revoke all on function ootd_private.threads_rotation_product(timestamptz) from public,anon,authenticated;
grant execute on function ootd_private.threads_rotation_product(timestamptz) to service_role;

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
   select pr.* into p from public.products pr where pr.id=ootd_private.threads_rotation_product(planned.slot);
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
