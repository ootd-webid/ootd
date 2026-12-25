CREATE OR REPLACE FUNCTION public.ootd_finish_market_daily(target uuid, expected_version timestamp with time zone, original_link text, retrieved boolean, market_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare p public.products%rowtype;q public.ootd_market_recommendations%rowtype;cfg public.ootd_market_settings%rowtype;
 review_only boolean:=coalesce(market_data->>'review_required','')='true';
 payload jsonb:=coalesce(market_data,'{}')-'reviews'-'review_required';before_value jsonb;after_value jsonb;outcome text;next_version timestamptz;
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
 or ('description'=any(cfg.fields) and jsonb_typeof(payload->'description')='string' and length(payload->>'description') between 5 and 3000)
 or ('variants'=any(cfg.fields) and (coalesce(payload->'sizes','[]')<>'[]'::jsonb or coalesce(payload->'colors','[]')<>'[]'::jsonb))

 );
 before_value:=jsonb_build_object('name',p.name,'price',p.price,'note',p.note,'sizes',p.sizes,'colors',p.colors);

 if retrieved and cfg.mode='automatic' and not review_only then
  update public.products set
   price=case when 'price'=any(cfg.fields) and jsonb_typeof(payload->'price')='number' and (payload->>'price') ~ '^[0-9]{1,10}$' and (payload->>'price')::numeric between 1 and 2147483647 then (payload->>'price')::int else price end,
   price_checked_at=case when 'price'=any(cfg.fields) and jsonb_typeof(payload->'price')='number' and (payload->>'price') ~ '^[0-9]{1,10}$' and (payload->>'price')::numeric between 1 and 2147483647 then now() else price_checked_at end,
   name=case when 'title'=any(cfg.fields) and jsonb_typeof(payload->'title')='string' and length(payload->>'title') between 5 and 120 then payload->>'title' else name end,
   note=case when 'description'=any(cfg.fields) and jsonb_typeof(payload->'description')='string' and length(payload->>'description') between 5 and 3000 then payload->>'description' else note end,
   sizes=case when 'variants'=any(cfg.fields) and jsonb_typeof(payload->'sizes')='array' and jsonb_array_length(payload->'sizes') between 1 and 20 then payload->'sizes' else sizes end,
   colors=case when 'variants'=any(cfg.fields) and jsonb_typeof(payload->'colors')='array' and jsonb_array_length(payload->'colors') between 1 and 20 then payload->'colors' else colors end
  where id=target;
  update public.product_images set alt=(select name from public.products where id=target) where product_id=target and alt=p.name;
 end if;
 select jsonb_build_object('name',name,'price',price,'note',note,'sizes',sizes,'colors',colors),updated_at into after_value,next_version from public.products where id=target;
 outcome:=case when not retrieved then 'unavailable' when (review_only or cfg.mode='review') then 'review' when before_value=after_value then 'unchanged' else 'updated' end;
 update public.ootd_market_recommendations set product_updated_at=next_version,checked_at=now(),
 last_success_at=case when retrieved then now() else last_success_at end,
 state=case when retrieved and (review_only or cfg.mode='review') then 'ready' else 'unavailable' end,
 market_data=case when retrieved and (review_only or cfg.mode='review') then payload else null end where product_id=target;
 insert into public.ootd_market_sync_log(product_id,product_name,outcome,before_data,after_data) values(target,p.name,outcome,before_value,after_value);
 -- Bound operational history for the Free plan.
 delete from public.ootd_market_sync_log where checked_at<now()-interval '180 days';
 return jsonb_build_object('ready',retrieved and (review_only or cfg.mode='review'),'outcome',outcome);
end $function$
;
revoke all on function public.ootd_finish_market_daily(uuid,timestamptz,text,boolean,jsonb) from public, anon, authenticated;
grant execute on function public.ootd_finish_market_daily(uuid,timestamptz,text,boolean,jsonb) to service_role;

create table public.ootd_research_history (
 id bigint generated always as identity primary key,
 product_id uuid not null references public.products(id) on delete cascade,
 changed_at timestamptz not null default now(),
 previous jsonb not null
);
create index ootd_research_history_lookup on public.ootd_research_history(product_id,id desc);
alter table public.ootd_research_history enable row level security;
revoke all on public.ootd_research_history from public,anon,authenticated;
grant select on public.ootd_research_history to authenticated;
create policy editor_history on public.ootd_research_history for select to authenticated
 using (public.ootd_can_edit_product(product_id) and exists(select 1 from public.products p where p.id=product_id and p.deleted_at is null));

create function ootd_private.capture_research_history() returns trigger
 language plpgsql security definer set search_path='' as $$
begin
 if row(old.name,old.price,old.note,old.sizes,old.colors) is distinct from row(new.name,new.price,new.note,new.sizes,new.colors) then
  insert into public.ootd_research_history(product_id,previous) values(old.id,
   jsonb_build_object('name',old.name,'price',old.price,'note',old.note,'sizes',old.sizes,'colors',old.colors));
  delete from public.ootd_research_history where product_id=old.id and id in
   (select id from public.ootd_research_history where product_id=old.id order by id desc offset 10);
 end if;
 return new;
end $$;
revoke all on function ootd_private.capture_research_history() from public,anon,authenticated;
create trigger ootd_research_history_capture after update of name,price,note,sizes,colors on public.products
 for each row execute function ootd_private.capture_research_history();
