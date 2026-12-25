-- Owner-controlled public comment automation; never enabled by migration.
create table public.ootd_comment_control(
 provider text primary key check(provider in ('facebook','instagram','threads')),
 mode text not null default 'off' check(mode in ('off','review','auto')),
 revision bigint not null default 0,
 enabled_since timestamptz,
 ticket uuid unique,
 dispatched_at timestamptz,
 claimed_at timestamptz,
 checked_at timestamptz,
 checked_revision bigint,
 check_code text check(check_code is null or check_code in ('ready','permission_missing','provider_unavailable','no_recent_posts'))
);
insert into public.ootd_comment_control(provider) values('facebook'),('instagram'),('threads');
create table public.ootd_comment_receipts(
 provider text not null references public.ootd_comment_control(provider),
 comment_id text not null check(comment_id ~ '^[0-9_]{1,100}$'),
 post_id text not null check(post_id ~ '^[0-9_]{1,100}$'),
 state text not null check(state in ('review','skipped','sending','replied','uncertain')),
 reason text not null check(reason in ('positive','question','sensitive','other','existing_reply','daily_limit')),
 excerpt text check(excerpt is null or char_length(excerpt)<=240),
 proposal text check(proposal is null or char_length(proposal)<=240),
 remote_id text check(remote_id is null or remote_id ~ '^[0-9_]{1,100}$'),
 ticket uuid not null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 primary key(provider,comment_id)
);
alter table public.ootd_comment_control enable row level security;
alter table public.ootd_comment_receipts enable row level security;
revoke all on public.ootd_comment_control,public.ootd_comment_receipts from public,anon,authenticated,service_role;
grant select,update on public.ootd_comment_control to service_role;
grant select,insert,update on public.ootd_comment_receipts to service_role;

create function public.ootd_comment_save(p_provider text,p_mode text,p_expected bigint) returns boolean language plpgsql security invoker set search_path='' as $$
declare rev bigint;
begin
 if p_mode is null or p_mode not in ('off','review','auto') then return false;end if;
 if p_provider='threads' then select revision into rev from public.ootd_threads_connection where id and state='valid' and expires_at>now();
 else select revision into rev from public.ootd_social_connection where id and state='valid' and (expires_at is null or expires_at>now()) and (data_expires_at is null or data_expires_at>now());end if;
 update public.ootd_comment_control set mode=p_mode,revision=revision+1,
 enabled_since=case when p_mode='off' then null when mode='off' or p_mode='auto' then now() else coalesce(enabled_since,now()) end,
 ticket=null,claimed_at=null,dispatched_at=null
 where provider=p_provider and revision=p_expected
 and (p_mode<>'auto' or (mode='review' and rev is not null and checked_revision=rev and check_code='ready' and checked_at>now()-interval '24 hours'));
 return found;
end $$;
create function ootd_private.comment_dispatch() returns void language plpgsql security invoker set search_path='' as $$
declare p text; t uuid;
begin
 if not pg_try_advisory_xact_lock(20261207,1500) then return;end if;
 update public.ootd_comment_receipts set state='uncertain',updated_at=now() where state='sending' and updated_at<now()-interval '5 minutes';
 -- Keep only de-duplication IDs after 7 days; comments outside the 48h window are never sent.
 update public.ootd_comment_receipts set excerpt=null,proposal=null where created_at<now()-interval '7 days' and (excerpt is not null or proposal is not null);
 delete from public.ootd_comment_receipts where created_at<now()-interval '30 days';
 foreach p in array array['facebook','instagram','threads'] loop
  update public.ootd_comment_control set ticket=gen_random_uuid(),dispatched_at=now(),claimed_at=null
   where provider=p and mode<>'off' and (ticket is null or dispatched_at<now()-interval '5 minutes') returning ticket into t;
  if not found then continue;end if;
  perform net.http_post(url:='https://iwpnvfoyjxhgaiegnaza.supabase.co/functions/v1/ootd-social',headers:=jsonb_build_object('Content-Type','application/json','x-ootd-comment-ticket',t::text),body:='{}'::jsonb,timeout_milliseconds:=90000);
 end loop;
end $$;
create function public.ootd_comment_claim(p_ticket uuid) returns jsonb language plpgsql security invoker set search_path='' as $$
declare j public.ootd_comment_control%rowtype; rev bigint; posts jsonb;
begin
 update public.ootd_comment_control set claimed_at=now() where ticket=p_ticket and mode<>'off' and claimed_at is null and dispatched_at>now()-interval '3 minutes' returning * into j;
 if not found then return null;end if;
 if j.provider='threads' then
  select revision into rev from public.ootd_threads_connection where id and state='valid' and expires_at>now();
  select coalesce(jsonb_agg(remote_id),'[]'::jsonb) into posts from (select remote_id from public.ootd_threads_queue where state='published' and remote_id~'^[0-9]{1,100}$' and slot>now()-interval '48 hours' order by slot desc limit 3) x;
 else
  select revision into rev from public.ootd_social_connection where id and state='valid' and (expires_at is null or expires_at>now()) and (data_expires_at is null or data_expires_at>now());
  select coalesce(jsonb_agg(remote_id),'[]'::jsonb) into posts from (select remote_id from public.ootd_social_publications where state='published' and remote_id~'^[0-9_]{1,100}$' and split_part(platform,'_',1)=j.provider and published_at>now()-interval '48 hours' order by published_at desc limit 3) x;
 end if;
 return jsonb_build_object('provider',j.provider,'mode',j.mode,'revision',j.revision,'connection_revision',rev,'enabled_since',j.enabled_since,'posts',posts);
end $$;
-- Record only provider-returned comments from a known published receipt. Claim before any public reply.
create function public.ootd_comment_record(p_ticket uuid,p_expected bigint,p_connection bigint,p_post text,p_comment text,p_created timestamptz,p_reason text,p_excerpt text,p_proposal text,p_send boolean) returns text language plpgsql security invoker set search_path='' as $$
declare j public.ootd_comment_control%rowtype; rev bigint; result text;
begin
 if p_post is null or p_comment is null or p_post!~'^[0-9_]{1,100}$' or p_comment!~'^[0-9_]{1,100}$' or p_reason is null or p_reason not in ('positive','question','sensitive','other','existing_reply') or p_created is null or p_created<now()-interval '48 hours' or p_created>now()+interval '2 minutes' or char_length(coalesce(p_excerpt,''))>240 or char_length(coalesce(p_proposal,''))>240 then return null;end if;
 select * into j from public.ootd_comment_control where ticket=p_ticket and revision=p_expected and mode<>'off' and claimed_at is not null and dispatched_at>now()-interval '3 minutes' for update;
 if not found or p_created<j.enabled_since then return null;end if;
 if j.provider='threads' then
  select revision into rev from public.ootd_threads_connection where id and state='valid' and expires_at>now() for update;
  if not exists(select 1 from public.ootd_threads_queue where state='published' and remote_id=p_post and slot>now()-interval '48 hours') then return null;end if;
 else
  select revision into rev from public.ootd_social_connection where id and state='valid' and (expires_at is null or expires_at>now()) and (data_expires_at is null or data_expires_at>now()) for update;
  if not exists(select 1 from public.ootd_social_publications where state='published' and remote_id=p_post and split_part(platform,'_',1)=j.provider and published_at>now()-interval '48 hours') then return null;end if;
 end if;
 if rev is null or rev is distinct from p_connection then return null;end if;
 result:=case when p_reason='existing_reply' then 'skipped' else 'review' end;
 if p_send is true and j.mode='auto' and p_reason='positive' and p_proposal in ('Terima kasih, Kak! Senang bisa berbagi inspirasi.','Makasih, Kak! Semoga inspirasinya bermanfaat.','Terima kasih sudah mampir, Kak!') then
  if (select count(*) from public.ootd_comment_receipts where provider=j.provider and state in ('sending','replied','uncertain') and created_at>now()-interval '24 hours')<20
   and (select count(*) from public.ootd_comment_receipts where provider=j.provider and ticket=p_ticket and state in ('sending','replied','uncertain'))<5 then result:='sending';
  else p_reason:='daily_limit';end if;
 end if;
 insert into public.ootd_comment_receipts(provider,comment_id,post_id,state,reason,excerpt,proposal,ticket)
 values(j.provider,p_comment,p_post,result,p_reason,p_excerpt,p_proposal,p_ticket) on conflict(provider,comment_id) do nothing;
 if not found then return null;end if;
 return result;
end $$;
create function public.ootd_comment_finish(p_ticket uuid,p_comment text,p_remote text) returns boolean language plpgsql security invoker set search_path='' as $$
begin
 if p_remote is not null and p_remote!~'^[0-9_]{1,100}$' then return false;end if;
 update public.ootd_comment_receipts set state=case when p_remote is null then 'uncertain' else 'replied' end,remote_id=p_remote,updated_at=now()
 where ticket=p_ticket and comment_id=p_comment and state='sending';
 return found;
end $$;
create function public.ootd_comment_check_finish(p_ticket uuid,p_expected bigint,p_connection bigint,p_code text) returns boolean language plpgsql security invoker set search_path='' as $$
declare j public.ootd_comment_control%rowtype; rev bigint;
begin
 if p_code is null or p_code not in ('ready','permission_missing','provider_unavailable','no_recent_posts') then return false;end if;
 select * into j from public.ootd_comment_control where ticket=p_ticket and revision=p_expected and claimed_at is not null for update;
 if not found then return false;end if;
 if j.provider='threads' then select revision into rev from public.ootd_threads_connection where id;else select revision into rev from public.ootd_social_connection where id;end if;
 if rev is distinct from p_connection and p_code='ready' then return false;end if;
 update public.ootd_comment_control set checked_at=now(),checked_revision=p_connection,check_code=p_code,ticket=null,claimed_at=null where provider=j.provider;
 return true;
end $$;
revoke all on function public.ootd_comment_save(text,text,bigint),public.ootd_comment_claim(uuid),public.ootd_comment_record(uuid,bigint,bigint,text,text,timestamptz,text,text,text,boolean),public.ootd_comment_finish(uuid,text,text),public.ootd_comment_check_finish(uuid,bigint,bigint,text),ootd_private.comment_dispatch() from public,anon,authenticated,service_role;
grant execute on function public.ootd_comment_save(text,text,bigint),public.ootd_comment_claim(uuid),public.ootd_comment_record(uuid,bigint,bigint,text,text,timestamptz,text,text,text,boolean),public.ootd_comment_finish(uuid,text,text),public.ootd_comment_check_finish(uuid,bigint,bigint,text) to service_role;
select cron.schedule('ootd-comment-automation','*/10 * * * *','select ootd_private.comment_dispatch()');
