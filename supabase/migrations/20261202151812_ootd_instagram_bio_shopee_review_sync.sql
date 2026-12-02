-- Instagram drafts: captions contain only disclosure and link-in-bio CTA; canonical niche/product hashtags are separate.
alter table public.ootd_social_queue add column comment_hashtags text[] not null default '{}';
create or replace function ootd_private.normalize_social_hashtags() returns trigger language plpgsql security definer set search_path='' as $$
declare tags text[]; body text;
begin
 if new.state='deleted' or new.product_id is null then new.comment_hashtags:='{}';return new;end if;
 tags:=public.ootd_fashion_tags(new.product_id);
 if tags is null then return new;end if;
 body:=btrim(regexp_replace(coalesce(new.caption,''),'#[[:alnum:]_]+','','g'),E' \t\r\n');
 body:=regexp_replace(body,'[ \t]+(\r?\n|$)','\1','g');
 if body='' then body:=new.product_name;end if;
 if new.platform like 'instagram_%' then
  body:=btrim(regexp_replace(body,'https?://[^[:space:]]+','','gi'),E' \t\r\n');
  if body='' then body:=new.product_name;end if;
  if body !~* '\mlink[[:space:]]+(yang[[:space:]]+ada[[:space:]]+)?di[[:space:]]+bio\M' then body:=body||E'\n\nCek produknya melalui link di bio.';end if;
  new.comment_hashtags:=tags;new.caption:=body||E'\n\n#afiliasi';
 else
  new.comment_hashtags:='{}';new.caption:=body||E'\n\n'||array_to_string(tags,' ')||' #afiliasi';
 end if;
 return new;
end $$;
update public.ootd_social_queue set caption=caption where state in ('draft','skipped') and platform like 'instagram_%' and product_id is not null;

-- Reviews are due independently of the 30-day price recommendation policy.
alter table public.ootd_market_recommendations add column review_checked_at timestamptz, add column review_status text not null default 'not_checked' check(review_status in ('not_checked','synced','no_reviews','unavailable'));
create or replace function public.ootd_claim_market_daily(run_ticket uuid) returns table(product_id uuid,product_updated_at timestamptz,name text,note text,affiliate_url text,marketplace text)
language plpgsql security invoker set search_path='' as $$
begin
 update public.ootd_market_daily_runs r set consumed_at=now() where r.ticket=run_ticket and r.consumed_at is null and r.created_at>now()-interval '10 minutes';
 if not found then return; end if;
 return query with candidates as (
 select p.id,p.updated_at,p.name,p.note,p.affiliate_url,p.marketplace::text as market
 from public.products p left join public.ootd_market_recommendations r on r.product_id=p.id
 where p.deleted_at is null and p.status='active'
 and (r.product_id is null or r.state<>'checking' or r.checked_at<=now()-interval '10 minutes' or r.product_updated_at<>p.updated_at)
 and ((p.first_published_at<=now()-interval '30 days'
 and (p.price_checked_at is null or p.price_checked_at<=now()-interval '30 days')
 and (r.product_id is null or r.product_updated_at<>p.updated_at or r.checked_at<=now()-case when r.state='ready' then interval '2 days' else interval '7 days' end))
 or (p.marketplace::text='shopee' and (r.review_checked_at is null or r.product_updated_at<>p.updated_at or r.review_checked_at<=now()-case when r.review_status='synced' then interval '7 days' else interval '1 day' end)))
 order by r.checked_at nulls first,p.first_published_at,p.id limit 3
 ),claimed as (
 insert into public.ootd_market_recommendations as r(product_id,product_updated_at,checked_at,state,market_data)
 select c.id,c.updated_at,now(),'checking',null from candidates c
 on conflict on constraint ootd_market_recommendations_pkey do update set product_updated_at=excluded.product_updated_at,checked_at=excluded.checked_at,state='checking',market_data=null
 returning r.product_id
 )
 select c.id,c.updated_at,c.name,c.note,c.affiliate_url,c.market from candidates c join claimed r on r.product_id=c.id;
end $$;
revoke all on function public.ootd_claim_market_daily(uuid) from public,anon,authenticated;
grant execute on function public.ootd_claim_market_daily(uuid) to service_role;
create or replace function public.ootd_enqueue_market_daily() returns bigint
language plpgsql security invoker set search_path='' as $$
declare t uuid; request_id bigint;
begin
 delete from public.ootd_market_daily_runs where day<(now() at time zone 'Asia/Jakarta')::date-30;
 if not exists (select 1 from public.products p left join public.ootd_market_recommendations r on r.product_id=p.id
 where p.deleted_at is null and p.status='active'
 and (r.product_id is null or r.state<>'checking' or r.checked_at<=now()-interval '10 minutes' or r.product_updated_at<>p.updated_at)
 and ((p.first_published_at<=now()-interval '30 days'
 and (p.price_checked_at is null or p.price_checked_at<=now()-interval '30 days')
 and (r.product_id is null or r.product_updated_at<>p.updated_at or r.checked_at<=now()-case when r.state='ready' then interval '2 days' else interval '7 days' end))
 or (p.marketplace::text='shopee' and (r.review_checked_at is null or r.product_updated_at<>p.updated_at or r.review_checked_at<=now()-case when r.review_status='synced' then interval '7 days' else interval '1 day' end)))) then return null; end if;
 insert into public.ootd_market_daily_runs(day) values((now() at time zone 'Asia/Jakarta')::date) on conflict do nothing returning ticket into t;
 if t is null then return null;end if;
 select net.http_post(url:='https://iwpnvfoyjxhgaiegnaza.supabase.co/functions/v1/ootd-caption',headers:=jsonb_build_object('Content-Type','application/json','apikey','sb_publishable_Ldoe9eBZqqHbVrNh6h2JSg_J9aOCemO','x-ootd-job-ticket',t::text),body:='{"action":"daily_market"}'::jsonb,timeout_milliseconds:=60000) into request_id;
 return request_id;
end $$;
revoke all on function public.ootd_enqueue_market_daily() from public,anon,authenticated,service_role;

-- Atomic finalization: service-only, compare current product version and exact URL;
-- never write guessed stars, prices, descriptions or other catalog fields.
create function public.ootd_finish_market_daily(target uuid,expected_version timestamptz,original_link text,retrieved boolean,market_data jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare p public.products%rowtype; q public.ootd_market_recommendations%rowtype; payload jsonb:=coalesce(market_data,'{}'); old_reviews jsonb; manual_reviews jsonb; new_reviews jsonb; merged jsonb; next_version timestamptz; review_result text; price_due boolean; ready boolean:=false;
begin
 select * into p from public.products where id=target for update;
 if not found or p.status<>'active' or p.deleted_at is not null or p.updated_at is distinct from expected_version or p.affiliate_url is distinct from original_link then return jsonb_build_object('ready',false,'review_status','stale');end if;
 select * into q from public.ootd_market_recommendations r where r.product_id=target for update;
 if not found or q.state<>'checking' or q.product_updated_at is distinct from expected_version then return jsonb_build_object('ready',false,'review_status','stale');end if;
 next_version:=p.updated_at;review_result:=q.review_status;
 if p.marketplace::text='shopee' then
  review_result:='unavailable';
  if retrieved is true then
   review_result:='no_reviews';
   if jsonb_typeof(payload->'reviews')='array' then
    select coalesce(jsonb_agg(jsonb_build_object('source','shopee','stars',v->'stars','text',v->>'text') order by ord),'[]'::jsonb) into new_reviews
    from (select distinct on (lower(btrim(x->>'text'))) x as v,i as ord from jsonb_array_elements(payload->'reviews') with ordinality as a(x,i)
     where jsonb_typeof(x)='object' and jsonb_typeof(x->'stars')='number' and x->>'stars' ~ '^[1-5]$'
      and jsonb_typeof(x->'text')='string' and x->>'text' like 'Ringkasan AI: %' and length(x->>'text') between 25 and 220
      and x->>'text' !~* '(https?://|www\.|[[:alnum:]._%+-]+@[[:alnum:].-]+\.[[:alpha:]]{2,})'
     order by lower(btrim(x->>'text')),i) d;
    if jsonb_array_length(new_reviews)>0 then
     old_reviews:=coalesce(p.reviews,'[]'::jsonb);
     select coalesce(jsonb_agg(v order by i),'[]'::jsonb) into manual_reviews from jsonb_array_elements(old_reviews) with ordinality a(v,i) where not (v->>'source'='shopee' and v->>'text' like 'Ringkasan AI: %');
     merged:=manual_reviews||coalesce((select jsonb_agg(v order by i) from (select v,i from jsonb_array_elements(new_reviews) with ordinality a(v,i) where not exists(select 1 from jsonb_array_elements(manual_reviews) m where lower(btrim(m->>'text'))=lower(btrim(v->>'text'))) order by i limit greatest(0,least(3,30-jsonb_array_length(manual_reviews)))) x),'[]'::jsonb);
     if merged is distinct from old_reviews then update public.products set reviews=merged where id=target returning updated_at into next_version;end if;
     review_result:='synced';
    end if;
   end if;
  end if;
 end if;
 price_due:=coalesce(p.first_published_at<=now()-interval '30 days' and (p.price_checked_at is null or p.price_checked_at<=now()-interval '30 days'),false);
 -- Keep manual price/size/color approval only on the existing 30-day policy.
 ready:=retrieved is true and price_due and (jsonb_typeof(payload->'price')='number' or jsonb_typeof(payload->'description')='string' or coalesce(payload->'sizes','[]'::jsonb)<>'[]'::jsonb or coalesce(payload->'colors','[]'::jsonb)<>'[]'::jsonb or coalesce(payload->'reviews','[]'::jsonb)<>'[]'::jsonb);
 update public.ootd_market_recommendations r set product_updated_at=next_version,state=case when ready then 'ready' else 'unavailable' end,market_data=case when ready then payload else null end,checked_at=now(),review_status=review_result,review_checked_at=case when p.marketplace::text='shopee' then now() else r.review_checked_at end where r.product_id=target;
 return jsonb_build_object('ready',ready,'review_status',review_result);
end $$;
revoke all on function public.ootd_finish_market_daily(uuid,timestamptz,text,boolean,jsonb) from public,anon,authenticated;
grant execute on function public.ootd_finish_market_daily(uuid,timestamptz,text,boolean,jsonb) to service_role;
