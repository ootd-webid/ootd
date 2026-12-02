create or replace function public.ootd_finish_market_daily(target uuid,expected_version timestamptz,original_link text,retrieved boolean,market_data jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare p public.products%rowtype;q public.ootd_market_recommendations%rowtype;cfg public.ootd_market_settings%rowtype;
 payload jsonb:=coalesce(market_data,'{}');result jsonb;before_value jsonb;after_value jsonb;outcome text;next_version timestamptz;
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
 if not ('reviews'=any(cfg.fields)) then payload:=jsonb_set(payload,'{reviews}','[]');end if;
 retrieved:=retrieved and (
 ('price'=any(cfg.fields) and jsonb_typeof(payload->'price')='number' and (payload->>'price') ~ '^[0-9]{1,10}$' and (payload->>'price')::numeric between 1 and 2147483647)
 or ('title'=any(cfg.fields) and jsonb_typeof(payload->'title')='string' and length(payload->>'title') between 5 and 120)
 or ('description'=any(cfg.fields) and jsonb_typeof(payload->'description')='string' and length(payload->>'description') between 5 and 1600)
 or ('variants'=any(cfg.fields) and (coalesce(payload->'sizes','[]')<>'[]'::jsonb or coalesce(payload->'colors','[]')<>'[]'::jsonb))
 or ('reviews'=any(cfg.fields) and coalesce(payload->'reviews','[]')<>'[]'::jsonb)
 );
 before_value:=jsonb_build_object('name',p.name,'price',p.price,'note',p.note,'sizes',p.sizes,'colors',p.colors,'reviews',p.reviews);
 -- Reuse the existing validated review merger; in review mode or when unselected, do not write reviews.
 result:=ootd_private.finish_market_legacy(target,expected_version,original_link,retrieved,
 case when cfg.mode='automatic' and 'reviews'=any(cfg.fields) then payload else payload-'reviews' end);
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
 select jsonb_build_object('name',name,'price',price,'note',note,'sizes',sizes,'colors',colors,'reviews',reviews),updated_at into after_value,next_version from public.products where id=target;
 outcome:=case when not retrieved then 'unavailable' when cfg.mode='review' then 'review' when before_value=after_value then 'unchanged' else 'updated' end;
 update public.ootd_market_recommendations set product_updated_at=next_version,checked_at=now(),
 last_success_at=case when retrieved then now() else last_success_at end,
 state=case when retrieved and cfg.mode='review' then 'ready' else 'unavailable' end,
 market_data=case when retrieved and cfg.mode='review' then payload else null end where product_id=target;
 insert into public.ootd_market_sync_log(product_id,product_name,outcome,before_data,after_data) values(target,p.name,outcome,before_value,after_value);
 -- Bound operational history for the Free plan.
 delete from public.ootd_market_sync_log where checked_at<now()-interval '180 days';
 return jsonb_build_object('ready',retrieved and cfg.mode='review','review_status',result->>'review_status','outcome',outcome);
end $$;
