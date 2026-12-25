alter table public.ootd_pinterest_connection add column publishing_enabled boolean not null default false;
create table public.ootd_pinterest_jobs(
 slot timestamptz primary key,
 stage text not null check(stage in ('TOFU','MOFU','BOFU')),
 product_id uuid not null,
 image_path text not null unique,
 product_name text not null,
 destination text not null,
 board_id text not null,
 connection_revision bigint not null,
 ticket uuid not null unique,
 state text not null default 'queued' check(state in ('queued','sending','published','failed','unknown')),
 remote_id text,
 error_code text,
 created_at timestamptz not null default now()
);
alter table public.ootd_pinterest_jobs enable row level security;
revoke all on public.ootd_pinterest_jobs from public,anon,authenticated,service_role;
grant select,update on public.ootd_pinterest_jobs to service_role;

create function ootd_private.pinterest_publish_tick() returns void
language plpgsql security definer set search_path='' as $$
declare
 c public.ootd_pinterest_connection%rowtype;
 p record;
 target_slot timestamptz;
 stage_name text;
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
 select (local_now::date+s.at_time) at time zone 'Asia/Jakarta',s.stage into target_slot,stage_name
 from (values ('08:00'::time,'TOFU'),('12:30'::time,'MOFU'),('16:30'::time,'MOFU'),('20:00'::time,'BOFU')) s(at_time,stage)
 where local_now>=local_now::date+s.at_time and local_now<local_now::date+s.at_time+interval '15 minutes'
 order by s.at_time desc limit 1;
 if not found or exists(select 1 from public.ootd_pinterest_jobs where slot=target_slot) then return;end if;
 select pr.id,pr.name,pr.slug,pr.affiliate_url,i.url into p
 from public.products pr join public.product_images i on i.product_id=pr.id
 where pr.status='active' and pr.deleted_at is null and i.alt like 'Visual AI:%'
 and exists(select 1 from storage.objects o where o.bucket_id='fashion-images' and o.name=i.url)
 and not exists(select 1 from public.ootd_pinterest_jobs j where j.image_path=i.url)
 and (stage_name<>'BOFU' or pr.affiliate_url~'^https://')
 order by (select max(j.slot) from public.ootd_pinterest_jobs j where j.product_id=pr.id) nulls first,pr.id,i.position,i.id limit 1;
 if not found then return;end if;
 ticket_id:=gen_random_uuid();
 insert into public.ootd_pinterest_jobs(slot,stage,product_id,image_path,product_name,destination,board_id,connection_revision,ticket)
 values(target_slot,stage_name,p.id,p.url,p.name,
 case when stage_name='BOFU' then p.affiliate_url else 'https://ootd.web.id/?produk='||p.slug end,
 c.board_id,c.revision,ticket_id);
 perform net.http_post(url:='https://iwpnvfoyjxhgaiegnaza.supabase.co/functions/v1/ootd-social',
 headers:=jsonb_build_object('Content-Type','application/json','x-ootd-pinterest-ticket',ticket_id::text),
 body:='{}'::jsonb,timeout_milliseconds:=30000);
end $$;
revoke all on function ootd_private.pinterest_publish_tick() from public,anon,authenticated;
select cron.schedule('ootd-pinterest-publish','*/2 * * * *','select ootd_private.pinterest_publish_tick()');
