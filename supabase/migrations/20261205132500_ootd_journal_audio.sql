-- Narration belongs to the saved content, not to status-only revisions.
alter table public.ootd_journal_articles add column narration_revision bigint not null default 0,
 add column publish_without_audio boolean not null default false;
create table public.ootd_journal_audio_jobs(
 id uuid primary key default gen_random_uuid(),
 article_id uuid not null references public.ootd_journal_articles(id) on delete cascade,
 article_revision bigint not null,
 state text not null default 'queued' check(state in ('queued','working','ready','failed','stale')),
 attempts integer not null default 0 check(attempts between 0 and 2),
 lease uuid, lease_until timestamptz, error_code text,
 model text, voice text, storage_path text, duration_seconds integer, bytes integer,
 created_at timestamptz not null default now(),
 unique(article_id,article_revision),
 check(state<>'ready' or (storage_path is not null and duration_seconds between 1 and 900 and bytes between 128 and 8000000))
);
create index ootd_journal_audio_queue on public.ootd_journal_audio_jobs(created_at) where state in ('queued','working');
alter table public.ootd_journal_audio_jobs enable row level security;
revoke all on public.ootd_journal_audio_jobs from public,anon,authenticated;
grant select(article_id,article_revision,state,duration_seconds) on public.ootd_journal_audio_jobs to anon;
grant select on public.ootd_journal_audio_jobs to authenticated;
grant select,insert,update on public.ootd_journal_audio_jobs to service_role;
create policy journal_audio_public on public.ootd_journal_audio_jobs for select to anon,authenticated using(
 state='ready' and exists(select 1 from public.ootd_journal_articles a where a.id=article_id and a.narration_revision=article_revision and a.status='published' and a.published_at<=now())
);
grant select(narration_revision) on public.ootd_journal_articles to anon;
create policy journal_audio_owner on public.ootd_journal_audio_jobs for select to authenticated using((select public.ootd_team_owner()));
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('ootd-journal-audio','ootd-journal-audio',false,8000000,array['audio/mpeg']) on conflict(id) do nothing;
-- Restrictive policies also protect against older broad Studio storage policies.
create policy journal_audio_storage_read on storage.objects as restrictive for select to authenticated using(bucket_id<>'ootd-journal-audio' or (select public.ootd_team_owner()));
create policy journal_audio_anon_read on storage.objects as restrictive for select to anon using(bucket_id<>'ootd-journal-audio');
create policy journal_audio_storage_insert on storage.objects as restrictive for insert to anon,authenticated with check(bucket_id<>'ootd-journal-audio');
create policy journal_audio_storage_update on storage.objects as restrictive for update to anon,authenticated using(bucket_id<>'ootd-journal-audio') with check(bucket_id<>'ootd-journal-audio');
create policy journal_audio_storage_delete on storage.objects as restrictive for delete to anon,authenticated using(bucket_id<>'ootd-journal-audio');
create policy journal_audio_owner_preview on storage.objects for select to authenticated using(bucket_id='ootd-journal-audio' and (select public.ootd_team_owner()));
create function ootd_private.journal_audio_guard() returns trigger language plpgsql set search_path='' as $$
declare changed boolean;
begin
 if tg_op='INSERT' then
  new.narration_revision:=0;
  changed:=true;
 else
  changed:=(new.title,new.excerpt,new.body,new.topic,new.product_ids) is distinct from (old.title,old.excerpt,old.body,old.topic,old.product_ids);
  new.narration_revision:=old.narration_revision+case when changed then 1 else 0 end;
 end if;
 if new.status<>'published' then new.publish_without_audio:=false;end if;
 if new.status='published' and (changed or tg_op='INSERT' or old.status is distinct from 'published') then
  if not new.publish_without_audio and not exists(select 1 from public.ootd_journal_audio_jobs j where j.article_id=new.id and j.article_revision=new.narration_revision and j.state='ready') then raise exception 'journal_audio_required';end if;
 end if;
 new.publish_without_audio:=false; -- explicit one-use publication override
 return new;
end $$;
create trigger journal_audio_guard before insert or update on public.ootd_journal_articles for each row execute function ootd_private.journal_audio_guard();
create function ootd_private.journal_audio_enqueue() returns trigger language plpgsql security definer set search_path='' as $$
begin
 update public.ootd_journal_audio_jobs set state='stale',lease=null,lease_until=null where article_id=new.id and article_revision<>new.narration_revision and state in ('queued','working');
 if new.status<>'archived' and length(btrim(new.excerpt))>=20 and length(btrim(new.body))>=200 and length(new.body)<=10000 then
  insert into public.ootd_journal_audio_jobs(article_id,article_revision) values(new.id,new.narration_revision) on conflict(article_id,article_revision) do nothing;
 end if;
 return new;
end $$;
create trigger journal_audio_enqueue after insert or update on public.ootd_journal_articles for each row execute function ootd_private.journal_audio_enqueue();
revoke all on function ootd_private.journal_audio_guard(),ootd_private.journal_audio_enqueue() from public,anon,authenticated;
insert into public.ootd_journal_audio_jobs(article_id,article_revision)
 select id,narration_revision from public.ootd_journal_articles where status='draft' and length(btrim(excerpt))>=20 and length(btrim(body)) between 200 and 10000 on conflict do nothing;
create function public.ootd_journal_audio_retry(target uuid) returns boolean language plpgsql security definer set search_path='' as $$
begin
 if public.ootd_team_owner() is distinct from true then raise exception 'owner_required';end if;
 update public.ootd_journal_audio_jobs j set state='queued',attempts=0,error_code=null,lease=null,lease_until=null
 from public.ootd_journal_articles a where a.id=target and j.article_id=a.id and j.article_revision=a.narration_revision and j.state='failed' and a.status<>'archived';
 return found;
end $$;
create function public.ootd_journal_audio_claim() returns jsonb language plpgsql security definer set search_path='' as $$
declare j public.ootd_journal_audio_jobs%rowtype; a public.ootd_journal_articles%rowtype;
begin
 update public.ootd_journal_audio_jobs set state='failed',error_code='lease_expired',lease=null,lease_until=null where state='working' and lease_until<now() and attempts>=2;
 select n.* into j from public.ootd_journal_audio_jobs n join public.ootd_journal_articles ar on ar.id=n.article_id and ar.narration_revision=n.article_revision where ar.status<>'archived' and n.attempts<2 and (n.state='queued' or (n.state='working' and n.lease_until<now())) order by n.created_at limit 1 for update of n skip locked;
 if not found then return null;end if;
 update public.ootd_journal_audio_jobs set state='working',attempts=attempts+1,lease=gen_random_uuid(),lease_until=now()+interval '15 minutes',error_code=null where id=j.id returning * into j;
 select * into a from public.ootd_journal_articles where id=j.article_id;
 if a.narration_revision<>j.article_revision or a.status='archived' then update public.ootd_journal_audio_jobs set state='stale' where id=j.id;return null;end if;
 return jsonb_build_object('id',j.id,'lease',j.lease,'title',a.title,'body',a.body,'topic',a.topic);
end $$;
create function public.ootd_journal_audio_finish(job uuid,claim uuid,code text default null,seconds integer default null,size_bytes integer default null,tts_model text default null,tts_voice text default null) returns boolean language plpgsql security definer set search_path='' as $$
begin
 update public.ootd_journal_audio_jobs j set state=case when code is null then 'ready' when j.attempts>=2 then 'failed' else 'queued' end,
 error_code=code,storage_path=case when code is null then job::text||'/'||claim::text||'.mp3' else null end,
 duration_seconds=seconds,bytes=size_bytes,model=tts_model,voice=tts_voice,lease=null,lease_until=null
 from public.ootd_journal_articles a where j.id=job and j.lease=claim and j.state='working' and j.lease_until>now() and a.id=j.article_id and a.narration_revision=j.article_revision and a.status<>'archived';
 return found;
end $$;
revoke all on function public.ootd_journal_audio_retry(uuid),public.ootd_journal_audio_claim(),public.ootd_journal_audio_finish(uuid,uuid,text,integer,integer,text,text) from public,anon,authenticated,service_role;
grant execute on function public.ootd_journal_audio_retry(uuid) to authenticated;
grant execute on function public.ootd_journal_audio_claim(),public.ootd_journal_audio_finish(uuid,uuid,text,integer,integer,text,text) to service_role;
create or replace function public.ootd_journal_tick() returns void language plpgsql security definer set search_path='' as $$
declare cfg public.ootd_journal_settings%rowtype; j public.ootd_journal_jobs%rowtype; today date:=(now() at time zone 'Asia/Jakarta')::date; d date; t uuid;
begin
 if not pg_try_advisory_xact_lock(704481124::bigint) then return;end if;
 select * into cfg from public.ootd_journal_settings where id;
 if not cfg.enabled then return;end if;
 update public.ootd_journal_jobs set state='failed',error_code='generation_expired' where state='generating' and (slot<=now() or (attempts>=2 and dispatched_at<now()-interval '10 minutes'));
 update public.ootd_journal_jobs set state='cancelled',error_code='publication_window_expired' where state='ready' and slot<now()-interval '1 hour';
 if cfg.auto_publish then
  for j in select * from public.ootd_journal_jobs where state='ready' and slot<=now() and slot>now()-interval '1 hour' and exists(select 1 from public.ootd_journal_articles a join public.ootd_journal_audio_jobs n on n.article_id=a.id and n.article_revision=a.narration_revision and n.state='ready' where a.id=ootd_journal_jobs.article_id and a.revision=ootd_journal_jobs.article_revision) for update skip locked loop
   update public.ootd_journal_articles set status='published' where id=j.article_id and revision=j.article_revision and status='draft' and cardinality(product_ids)>0 and exists(select 1 from public.products p join public.categories c on c.id=p.category_id where p.id=any(product_ids) and p.status='active' and p.deleted_at is null and c.is_visible);
   if found then update public.ootd_journal_jobs set state='published',error_code=null where day=j.day;else update public.ootd_journal_jobs set state='cancelled',error_code='draft_changed_or_products_unavailable' where day=j.day;end if;
  end loop;
 end if;
 for d in select generate_series(today,today+2,interval '1 day')::date loop
  if (d+cfg.publish_time) at time zone 'Asia/Jakarta'>now()+interval '10 minutes' then insert into public.ootd_journal_jobs(day,slot) values(d,(d+cfg.publish_time) at time zone 'Asia/Jakarta') on conflict(day) do nothing;end if;
 end loop;
 select * into j from public.ootd_journal_jobs where state='generating' and slot>now() and attempts<2 and (dispatched_at is null or dispatched_at<now()-interval '10 minutes') order by slot limit 1 for update skip locked;
 if not found then return;end if;
 t:=gen_random_uuid();update public.ootd_journal_jobs set ticket=t,claimed_at=null,dispatched_at=now(),attempts=attempts+1 where day=j.day;
 perform net.http_post(url:='https://iwpnvfoyjxhgaiegnaza.supabase.co/functions/v1/ootd-caption',headers:=jsonb_build_object('Content-Type','application/json','x-ootd-journal-ticket',t::text),body:='{}'::jsonb,timeout_milliseconds:=90000);
end $$;

create function public.ootd_journal_audio_public_path(target_slug text,target_revision bigint) returns text language sql stable security definer set search_path='' as $$
 select j.storage_path from public.ootd_journal_articles a join public.ootd_journal_audio_jobs j on j.article_id=a.id and j.article_revision=a.narration_revision
 where a.slug=target_slug and a.narration_revision=target_revision and a.status='published' and a.published_at<=now() and j.state='ready'
$$;
revoke all on function public.ootd_journal_audio_public_path(text,bigint) from public,anon,authenticated,service_role;
grant execute on function public.ootd_journal_audio_public_path(text,bigint) to service_role;
