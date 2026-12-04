create table ootd_private.retired_product_reviews(product_id uuid primary key, reviews jsonb not null, archived_at timestamptz not null default now());
alter table ootd_private.retired_product_reviews enable row level security;
revoke all on ootd_private.retired_product_reviews from public,anon,authenticated,service_role;
insert into ootd_private.retired_product_reviews(product_id,reviews) select id,reviews from public.products where reviews is not null and reviews<>'[]'::jsonb;
update public.products set reviews='[]'::jsonb where reviews is distinct from '[]'::jsonb;
alter table public.products add constraint ootd_product_reviews_retired check(reviews is not distinct from '[]'::jsonb);
update public.ootd_market_settings set fields=case when cardinality(array_remove(fields,'reviews'))=0 then array['price','title','description','variants'] else array_remove(fields,'reviews') end where id;
alter table public.ootd_market_settings drop constraint ootd_market_settings_fields_check;
alter table public.ootd_market_settings add constraint ootd_market_settings_fields_check check(cardinality(fields) between 1 and 4 and fields <@ array['price','title','description','variants'] and array_position(fields,null) is null);
update public.ootd_market_recommendations set market_data=market_data-'reviews' where market_data ? 'reviews';
CREATE OR REPLACE FUNCTION public.ootd_finish_market_daily(target uuid, expected_version timestamp with time zone, original_link text, retrieved boolean, market_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare p public.products%rowtype;q public.ootd_market_recommendations%rowtype;cfg public.ootd_market_settings%rowtype;
 payload jsonb:=coalesce(market_data,'{}')-'reviews';before_value jsonb;after_value jsonb;outcome text;next_version timestamptz;
begin
 select * into cfg from public.ootd_market_settings where id for share;
 select * into p from public.products where id=target for update;
 if not found then return jsonb_build_object('ready',false,'review_status','stale');end if;
 select * into q from public.ootd_market_recommendations where product_id=target for update;
 if not found or q.state<>'checking' or q.product_updated_at is distinct from expected_version then return jsonb_build_object('ready',false,'review_status','stale');end if;
 if not cfg.enabled or q.settings_revision is distinct from cfg.revision or p.updated_at is distinct from expected_version or p.affiliate_url is distinct from original_link or p.status<>'active' or p.deleted_at is not null or p.first_published_at is null or p.first_published_at>now()-make_interval(days=>cfg.min_age_days) then
  update public.ootd_market_recommendations set state='unavailable',market_data=null,checked_at=now() where product_id=target;
  insert into public.ootd_market_sync_log(product_id,product_name,outcome) values(p.id,p.name,'stale');
  return jsonb_build_object('ready',false,'review_status','stale');
 end if;
 if not ('price'=any(cfg.fields)) then payload:=jsonb_set(payload,'{price}','null');end if;
 if not ('title'=any(cfg.fields)) then payload:=payload-'title';end if;
 if not ('description'=any(cfg.fields)) then payload:=jsonb_set(payload,'{description}','null');end if;
 if not ('variants'=any(cfg.fields)) then payload:=jsonb_set(jsonb_set(payload,'{sizes}','[]'),'{colors}','[]');end if;

 retrieved:=retrieved and (
 ('price'=any(cfg.fields) and jsonb_typeof(payload->'price')='number' and (payload->>'price') ~ '^[0-9]{1,10}$' and (payload->>'price')::numeric between 1 and 2147483647)
 or ('title'=any(cfg.fields) and jsonb_typeof(payload->'title')='string' and length(payload->>'title') between 5 and 120)
 or ('description'=any(cfg.fields) and jsonb_typeof(payload->'description')='string' and length(payload->>'description') between 5 and 1600)
 or ('variants'=any(cfg.fields) and (coalesce(payload->'sizes','[]')<>'[]'::jsonb or coalesce(payload->'colors','[]')<>'[]'::jsonb))

 );
 before_value:=jsonb_build_object('name',p.name,'price',p.price,'note',p.note,'sizes',p.sizes,'colors',p.colors);

 if retrieved and cfg.mode='automatic' then
  update public.products set
   price=case when 'price'=any(cfg.fields) and jsonb_typeof(payload->'price')='number' and (payload->>'price') ~ '^[0-9]{1,10}$' and (payload->>'price')::numeric between 1 and 2147483647 then (payload->>'price')::int else price end,
   price_checked_at=case when 'price'=any(cfg.fields) and jsonb_typeof(payload->'price')='number' and (payload->>'price') ~ '^[0-9]{1,10}$' and (payload->>'price')::numeric between 1 and 2147483647 then now() else price_checked_at end,
   name=case when 'title'=any(cfg.fields) and jsonb_typeof(payload->'title')='string' and length(payload->>'title') between 5 and 120 then payload->>'title' else name end,
   note=case when 'description'=any(cfg.fields) and jsonb_typeof(payload->'description')='string' and length(payload->>'description') between 5 and 1600 then payload->>'description' else note end,
   sizes=case when 'variants'=any(cfg.fields) and jsonb_typeof(payload->'sizes')='array' and jsonb_array_length(payload->'sizes') between 1 and 20 then payload->'sizes' else sizes end,
   colors=case when 'variants'=any(cfg.fields) and jsonb_typeof(payload->'colors')='array' and jsonb_array_length(payload->'colors') between 1 and 20 then payload->'colors' else colors end
  where id=target;
  update public.product_images set alt=(select name from public.products where id=target) where product_id=target and alt=p.name;
 end if;
 select jsonb_build_object('name',name,'price',price,'note',note,'sizes',sizes,'colors',colors),updated_at into after_value,next_version from public.products where id=target;
 outcome:=case when not retrieved then 'unavailable' when cfg.mode='review' then 'review' when before_value=after_value then 'unchanged' else 'updated' end;
 update public.ootd_market_recommendations set product_updated_at=next_version,checked_at=now(),
 last_success_at=case when retrieved then now() else last_success_at end,
 state=case when retrieved and cfg.mode='review' then 'ready' else 'unavailable' end,
 market_data=case when retrieved and cfg.mode='review' then payload else null end where product_id=target;
 insert into public.ootd_market_sync_log(product_id,product_name,outcome,before_data,after_data) values(target,p.name,outcome,before_value,after_value);
 -- Bound operational history for the Free plan.
 delete from public.ootd_market_sync_log where checked_at<now()-interval '180 days';
 return jsonb_build_object('ready',retrieved and cfg.mode='review','outcome',outcome);
end $function$
;

