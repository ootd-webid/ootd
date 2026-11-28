create function public.ootd_popular_products() returns table(product_id uuid,total bigint)
language sql stable security invoker set search_path='' as $$
 select c.product_id,count(*) from public.clicks c join public.products p on p.id=c.product_id join public.categories k on k.id=p.category_id where not c.is_bot and c.created_at>=now()-interval '30 days' and p.deleted_at is null and p.status in ('active','soldout') and k.is_visible group by c.product_id
$$;
revoke all on function public.ootd_popular_products() from public,anon,authenticated;
grant execute on function public.ootd_popular_products() to service_role;
create function public.ootd_admin_metrics(days integer) returns jsonb language sql stable security invoker set search_path='' as $$
 with events as (select * from public.clicks where not is_bot and created_at>=current_date-(least(90,greatest(1,days))-1)), daily as (select created_at::date as event_date,count(*) total from events group by 1), sources as (select coalesce(src,'Langsung') source,count(*) total from events group by 1 order by 2 desc limit 10), top_products as (select p.name,count(*) total from events e join public.products p on p.id=e.product_id group by p.id,p.name order by 2 desc limit 5)
 select jsonb_build_object('clicks',(select count(*) from events),'visits',(select count(*) from public.visits where not is_bot and created_at>=current_date-(least(90,greatest(1,days))-1)),'daily',coalesce((select jsonb_agg(d order by event_date) from daily d),'[]'::jsonb),'sources',coalesce((select jsonb_agg(s) from sources s),'[]'::jsonb),'top',coalesce((select jsonb_agg(t) from top_products t),'[]'::jsonb))
$$;
revoke all on function public.ootd_admin_metrics(integer) from public,anon;
grant execute on function public.ootd_admin_metrics(integer) to authenticated;
create function public.ootd_log_event(kind text,product uuid,visitor text,device_kind text,source text,host text,bot boolean) returns void language plpgsql security invoker set search_path='' as $$
begin
 perform pg_advisory_xact_lock(hashtextextended(visitor,0));
 if kind='click' then
 if exists(select from public.products where id=product and deleted_at is null and status='active') and (select count(*) from public.clicks where visitor_hash=visitor and created_at>now()-interval '1 minute')<12 then
 insert into public.clicks(product_id,visitor_hash,device,src,referrer_host,is_bot) values(product,visitor,device_kind,source,host,bot);
 end if;
 elsif kind='visit' and not exists(select from public.visits where visitor_hash=visitor and created_at>now()-interval '30 minutes') then
 insert into public.visits(path,src,device,visitor_hash,is_bot) values('/',source,device_kind,visitor,bot);
 end if;
end $$;
revoke all on function public.ootd_log_event(text,uuid,text,text,text,text,boolean) from public,anon,authenticated;
grant execute on function public.ootd_log_event(text,uuid,text,text,text,text,boolean) to service_role;
