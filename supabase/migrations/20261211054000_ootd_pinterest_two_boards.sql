alter table public.ootd_pinterest_connection
 add column affiliate_board_id text check(affiliate_board_id ~ '^[0-9]{1,32}$'),
 add column affiliate_board_name text check(length(affiliate_board_name) between 1 and 250);
update public.ootd_pinterest_connection set publishing_enabled=false where publishing_enabled;
alter table public.ootd_pinterest_connection add constraint pinterest_publishing_has_distinct_boards
 check(not publishing_enabled or (board_id is not null and affiliate_board_id is not null and board_id<>affiliate_board_id));

create or replace function ootd_private.clear_pinterest_board_on_account_change()
returns trigger language plpgsql set search_path='' as $$
begin
 if new.username is distinct from old.username or new.state='disconnected' then
  new.board_id:=null;
  new.board_name:=null;
  new.affiliate_board_id:=null;
  new.affiliate_board_name:=null;
  new.publishing_enabled:=false;
 end if;
 return new;
end $$;

create or replace function ootd_private.pinterest_publish_tick() returns void
language plpgsql security definer set search_path='' as $$
declare
 c public.ootd_pinterest_connection%rowtype;
 p record;
 target_slot timestamptz;
 stage_name text;
 content_style text;
 ticket_id uuid;
 local_now timestamp:=now() at time zone 'Asia/Jakarta';
begin
 if not pg_try_advisory_xact_lock(704481127::bigint) then return;end if;
 update public.ootd_pinterest_jobs set state='unknown',error_code='confirmation_missing'
 where state='sending' and created_at<now()-interval '15 minutes';
 update public.ootd_pinterest_jobs set state='failed',error_code='dispatch_expired'
 where state='queued' and created_at<now()-interval '15 minutes';
 select * into c from public.ootd_pinterest_connection where id and publishing_enabled and state='valid'
 and board_id is not null and affiliate_board_id is not null and expires_at>now()+interval '2 minutes';
 if not found then return;end if;
 select (local_now::date+s.at_time) at time zone 'Asia/Jakarta',s.stage,s.style into target_slot,stage_name,content_style
 from public.ootd_pinterest_slots s
 where local_now>=local_now::date+s.at_time and local_now<local_now::date+s.at_time+interval '15 minutes'
 order by s.at_time desc limit 1;
 if not found then return;end if;
 select ticket into ticket_id from public.ootd_pinterest_jobs where slot=target_slot and state='queued';
 if not found then
 if exists(select 1 from public.ootd_pinterest_jobs where slot=target_slot) then return;end if;
 select pr.id,pr.name,pr.slug,pr.affiliate_url,i.url into p
 from public.products pr join public.product_images i on i.product_id=pr.id
 where pr.status='active' and pr.deleted_at is null and i.alt like 'Visual AI:%'
 and exists(select 1 from storage.objects o where o.bucket_id='fashion-images' and o.name=i.url)
 and not exists(select 1 from public.ootd_pinterest_jobs j where j.image_path=i.url)
 and (stage_name<>'BOFU' or pr.affiliate_url~'^https://')
 order by exists(select 1 from public.ootd_pinterest_jobs j where j.product_id=pr.id and j.stage='BOFU' and (j.slot at time zone 'Asia/Jakarta')::date=local_now::date), (select max(j.slot) from public.ootd_pinterest_jobs j where j.product_id=pr.id) nulls first,pr.id,i.position,i.id limit 1;
 if not found then return;end if;
 ticket_id:=gen_random_uuid();
 insert into public.ootd_pinterest_jobs(slot,stage,product_id,image_path,product_name,destination,board_id,connection_revision,ticket,style)
 values(target_slot,stage_name,p.id,p.url,p.name,
 case when stage_name='BOFU' then p.affiliate_url else 'https://ootd.web.id/?produk='||p.slug end,
 case when stage_name='BOFU' then c.affiliate_board_id else c.board_id end,c.revision,ticket_id,content_style);
 end if;
 perform net.http_post(url:='https://iwpnvfoyjxhgaiegnaza.supabase.co/functions/v1/ootd-social',
 headers:=jsonb_build_object('Content-Type','application/json','x-ootd-pinterest-ticket',ticket_id::text),
 body:='{}'::jsonb,timeout_milliseconds:=30000);
end $$;
