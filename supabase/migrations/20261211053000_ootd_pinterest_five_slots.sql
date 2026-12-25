create table public.ootd_pinterest_slots(
 at_time time primary key,
 stage text not null check(stage in ('TOFU','MOFU','BOFU')),
 style text not null unique,
 label text not null
);
insert into public.ootd_pinterest_slots values
 ('08:00','TOFU','inspiration','Inspirasi outfit'),
 ('12:30','MOFU','styling','Ide padu padan'),
 ('16:30','MOFU','color','Inspirasi warna'),
 ('18:15','BOFU','product_details','Detail dan pilihan produk'),
 ('20:00','BOFU','product_pick','Rekomendasi produk');
alter table public.ootd_pinterest_slots enable row level security;
revoke all on public.ootd_pinterest_slots from public,anon,authenticated,service_role;
grant select on public.ootd_pinterest_slots to service_role;
alter table public.ootd_pinterest_jobs add column style text;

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
 and board_id is not null and expires_at>now()+interval '2 minutes';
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
 c.board_id,c.revision,ticket_id,content_style);
 end if;
 perform net.http_post(url:='https://iwpnvfoyjxhgaiegnaza.supabase.co/functions/v1/ootd-social',
 headers:=jsonb_build_object('Content-Type','application/json','x-ootd-pinterest-ticket',ticket_id::text),
 body:='{}'::jsonb,timeout_milliseconds:=30000);
end $$;
