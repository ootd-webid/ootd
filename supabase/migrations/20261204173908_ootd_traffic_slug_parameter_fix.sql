CREATE OR REPLACE FUNCTION public.ootd_record_traffic(kind text, slug text, channel text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare target uuid:='00000000-0000-0000-0000-000000000000'; d date:=(now() at time zone 'Asia/Jakarta')::date; m timestamptz:=date_trunc('minute',now()); b public.ootd_traffic_budget%rowtype;
begin
 if kind is null or kind not in ('view','click') or channel is null or channel not in ('direct','facebook','instagram','threads','pinterest','whatsapp','google','other') then return false;end if;
 if slug is null then
  if kind<>'view' then return false;end if;
 else
  if slug!~'^[a-z0-9][a-z0-9-]{0,240}$' then return false;end if;
  select p.id into target from public.products p where p.slug=$2 and p.deleted_at is null and p.status in ('active','soldout') and (kind='view' or p.status='active') limit 1;
  if not found then return false;end if;
 end if;
 select * into b from public.ootd_traffic_budget where id for update;
 if not found then return false;end if;
 if (b.minute_at=m and b.minute_count>=300) or (b.day=d and b.day_count>=50000) then return false;end if;
 update public.ootd_traffic_budget set minute_at=m,minute_count=case when b.minute_at=m then b.minute_count+1 else 1 end,day=d,day_count=case when b.day=d then b.day_count+1 else 1 end where id;
 insert into public.ootd_traffic_daily(day,product_id,source,views,purchase_clicks)
 values(d,target,channel,case when kind='view' then 1 else 0 end,case when kind='click' then 1 else 0 end)
 on conflict(day,product_id,source) do update set views=ootd_traffic_daily.views+excluded.views,purchase_clicks=ootd_traffic_daily.purchase_clicks+excluded.purchase_clicks;
 return true;
end $function$
;
