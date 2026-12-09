-- Explicit one-time refresh of unpublished scheduled content. No public sends.
create table public.ootd_draft_refresh_jobs(
 id uuid primary key default gen_random_uuid(),
 kind text not null check(kind in ('commercial','threads','editorial','journal')),
 target uuid not null,
 slot timestamptz not null,
 snapshot text not null check(snapshot~'^[0-9a-f]{32}$'),
 state text not null default 'queued' check(state in ('queued','generating','candidate','applied','failed','cancelled')),
 attempts int not null default 0 check(attempts between 0 and 2),
 ticket uuid unique, dispatched_at timestamptz, claimed_at timestamptz,
 output jsonb, provider text check(provider in ('openai','gemini')),
 reason text check(reason is null or reason~'^[a-z0-9_]{1,80}$'),
 created_at timestamptz not null default now(), finished_at timestamptz,
 unique(kind,target,snapshot)
);
alter table public.ootd_draft_refresh_jobs enable row level security;
revoke all on public.ootd_draft_refresh_jobs from public,anon,authenticated,service_role;
grant select,insert,update on public.ootd_draft_refresh_jobs to service_role;
create index ootd_draft_refresh_pending on public.ootd_draft_refresh_jobs(state,slot) where state in ('queued','generating');

-- Fingerprint only relevant content and revision fields. A manual edit or source
-- product update invalidates the candidate. Never include secrets in this data.
create function ootd_private.refresh_source(k text,target_id uuid) returns jsonb language plpgsql stable security invoker set search_path='' as $source$
declare q public.ootd_social_queue%rowtype; t public.ootd_threads_queue%rowtype; a public.ootd_journal_articles%rowtype; p public.products%rowtype; j public.ootd_journal_jobs%rowtype; s text; cat text; category_name text; products jsonb; versions jsonb; snap text; surface text;
begin
 if k in ('commercial','editorial') then
  select * into q from public.ootd_social_queue where id=target_id and state='draft' and archived_at is null and edited_at is null and slot>now()+interval '6 hours' and slot<=now()+interval '72 hours';
  if not found or q.editorial is distinct from (k='editorial') or exists(select 1 from public.ootd_social_publications where queue_id=q.id) then return null;end if;
  if k='commercial' then
   if q.platform not in ('facebook_reels','facebook_feed','facebook_text','instagram_reels','instagram_feed') then return null;end if;
   select * into p from public.products where id=q.product_id and status='active' and deleted_at is null and affiliate_url=q.affiliate_url;
   if not found then return null;end if;
   select slug,name into cat,category_name from public.categories where id=p.category_id;
   snap:=md5(jsonb_build_array(q.revision,q.slot,q.platform,q.product_id,q.affiliate_url,q.caption,q.media_paths,p.updated_at)::text);
   return jsonb_build_object('snapshot',snap,'surface',q.platform,'platform',split_part(q.platform,'_',1),'slot',q.slot,'commercial',true,'old',q.caption,'product_id',p.id,'category_slug',cat,'product',jsonb_build_object('nama',p.name,'deskripsi',left(p.note,1600),'ukuran',p.sizes,'warna',p.colors,'kategori',category_name));
  end if;
  if q.platform='instagram_feed' then select style into s from public.ootd_instagram_editorial_jobs where queue_id=q.id and state='ready' and slot=q.slot;
  elsif q.platform in ('facebook_feed','facebook_text') then select style into s from public.ootd_facebook_editorial_jobs where queue_id=q.id and state='ready' and slot=q.slot;
  else return null;end if;
  if s is null then return null;end if;
  snap:=md5(jsonb_build_array(q.revision,q.slot,q.platform,q.caption,q.media_paths,s)::text);
  return jsonb_build_object('snapshot',snap,'surface',split_part(q.platform,'_',1)||'_editorial','platform',split_part(q.platform,'_',1),'slot',q.slot,'commercial',false,'style',s,'old',q.caption);
 elsif k='threads' then
  select * into t from public.ootd_threads_queue where id=target_id and source='auto' and state='queued' and slot>now()+interval '6 hours' and slot<=now()+interval '72 hours' and publish_attempts=0 and video_prepare_attempts=0 and video_container_id is null and remote_id is null and ticket is null;
  if not found then return null;end if;
  if t.product_id is not null then
   select * into p from public.products where id=t.product_id and status='active' and deleted_at is null and affiliate_url=t.affiliate_url;
   if not found then return null;end if;
  end if;
  snap:=md5(jsonb_build_array(t.slot,t.product_id,t.affiliate_url,t.caption,t.topic,t.style,t.content_kind,t.media_paths,p.updated_at)::text);
  return jsonb_build_object('snapshot',snap,'surface','threads','slot',t.slot,'commercial',t.product_id is not null,'style',t.style,'old',t.caption,'affiliate_url',t.affiliate_url,'product',case when t.product_id is not null then jsonb_build_object('name',p.name,'note',left(p.note,1600),'sizes',p.sizes,'colors',p.colors) else null end);
 elsif k='journal' then
  select * into j from public.ootd_journal_jobs where article_id=target_id and state='ready' and slot>now()+interval '6 hours' and slot<=now()+interval '72 hours';
  if not found then return null;end if;
  select * into a from public.ootd_journal_articles where id=target_id and status='draft' and revision=j.article_revision;
  if not found then return null;end if;
  select jsonb_agg(jsonb_build_object('id',pr.id,'name',pr.name,'note',left(pr.note,1600),'category',c.name) order by pr.id),jsonb_agg(jsonb_build_array(pr.id,pr.updated_at) order by pr.id) into products,versions
  from public.products pr join public.categories c on c.id=pr.category_id where pr.id=any(a.product_ids) and pr.status='active' and pr.deleted_at is null and c.is_visible;
  if coalesce(jsonb_array_length(products),0)<>cardinality(a.product_ids) or cardinality(a.product_ids) not between 1 and 5 then return null;end if;
  snap:=md5(jsonb_build_array(a.revision,a.narration_revision,j.slot,a.slug,a.product_ids,versions)::text);
  return jsonb_build_object('snapshot',snap,'surface','journal','slot',j.slot,'commercial',false,'products',products,'old_title',a.title,'old_excerpt',a.excerpt);
 end if;
 return null;
end $source$;
revoke all on function ootd_private.refresh_source(text,uuid) from public,anon,authenticated,service_role;
grant execute on function ootd_private.refresh_source(text,uuid) to service_role;

-- Called explicitly only after actual P0 receipts have been checked. No historical
-- replay, manual rows or near-due drafts. Repeating the same snapshot is idempotent.
create function public.ootd_draft_refresh_enqueue() returns integer language plpgsql security invoker set search_path='' as $enqueue$
declare r record; src jsonb; n integer:=0; added integer;
begin
 perform pg_advisory_xact_lock(704481146::bigint);
 for r in
  select case when editorial then 'editorial' else 'commercial' end as kind,id,slot from public.ootd_social_queue where state='draft' and archived_at is null and edited_at is null and slot between now()+interval '6 hours' and now()+interval '72 hours'
  union all select 'threads',id,slot from public.ootd_threads_queue where state='queued' and source='auto' and slot between now()+interval '6 hours' and now()+interval '72 hours'
  union all select 'journal',article_id,slot from public.ootd_journal_jobs where state='ready' and article_id is not null and slot between now()+interval '6 hours' and now()+interval '72 hours'
  order by 3 limit 100
 loop
  if exists(select 1 from public.ootd_draft_refresh_jobs x where x.kind=r.kind and x.target=r.id and x.state in ('queued','generating','candidate','applied')) then continue;end if;
  src:=ootd_private.refresh_source(r.kind,r.id);
  if src is null then continue;end if;
  insert into public.ootd_draft_refresh_jobs(kind,target,slot,snapshot) values(r.kind,r.id,r.slot,src->>'snapshot') on conflict do nothing;
  get diagnostics added=row_count;n:=n+added;
 end loop;
 return n;
end $enqueue$;
revoke all on function public.ootd_draft_refresh_enqueue() from public,anon,authenticated,service_role;
grant execute on function public.ootd_draft_refresh_enqueue() to service_role;

create function ootd_private.draft_refresh_tick() returns bigint language plpgsql security invoker set search_path='' as $tick$
declare j public.ootd_draft_refresh_jobs%rowtype; request_id bigint;
begin
 if not pg_try_advisory_xact_lock(704481146::bigint) then return null;end if;
 update public.ootd_draft_refresh_jobs set state='cancelled',ticket=null,finished_at=now(),reason='preparation_deadline' where state in ('queued','generating','candidate') and slot<=now()+interval '6 hours';
 update public.ootd_draft_refresh_jobs set state=case when attempts<2 then 'queued' else 'failed' end,ticket=null,claimed_at=null,reason='generation_timeout',finished_at=case when attempts>=2 then now() else null end where state='generating' and dispatched_at<now()-interval '5 minutes';
 if exists(select 1 from public.ootd_draft_refresh_jobs where state='generating') or exists(select 1 from public.ootd_scheduled_caption_jobs where state='generating') then return null;end if;
 select * into j from public.ootd_draft_refresh_jobs where state='queued' and attempts<2 order by slot,id limit 1 for update skip locked;
 if not found then return null;end if;
 update public.ootd_draft_refresh_jobs set state='generating',attempts=attempts+1,ticket=gen_random_uuid(),dispatched_at=now(),claimed_at=null where id=j.id returning * into j;
 select net.http_post(url:='https://iwpnvfoyjxhgaiegnaza.supabase.co/functions/v1/ootd-caption',headers:=jsonb_build_object('Content-Type','application/json','x-ootd-draft-refresh-ticket',j.ticket::text,'x-ootd-draft-refresh-kind',j.kind),body:='{}'::jsonb,timeout_milliseconds:=90000) into request_id;
 return request_id;
end $tick$;
revoke all on function ootd_private.draft_refresh_tick() from public,anon,authenticated,service_role;
grant execute on function ootd_private.draft_refresh_tick() to service_role;

create function public.ootd_draft_refresh_claim(run_ticket uuid,expected_kind text) returns jsonb language plpgsql security invoker set search_path='' as $claim$
declare j public.ootd_draft_refresh_jobs%rowtype; src jsonb; recent jsonb; plan jsonb;
begin
 select * into j from public.ootd_draft_refresh_jobs where ticket=run_ticket and kind=expected_kind and state='generating' and claimed_at is null and dispatched_at>now()-interval '3 minutes' for update;
 if not found then return null;end if;
 src:=ootd_private.refresh_source(j.kind,j.target);
 if src is null or src->>'snapshot' is distinct from j.snapshot then
  update public.ootd_draft_refresh_jobs set state='cancelled',ticket=null,finished_at=now(),reason='source_changed' where id=j.id;return null;
 end if;
 plan:=ootd_private.plan_content(src->>'surface',j.slot,(src->>'commercial')::boolean);
 if j.kind='threads' and (src->>'commercial')::boolean then
  src:=src||jsonb_build_object('style',case when plan->>'stage'='bofu' then 'direct' else 'soft' end);
 end if;
 if j.kind='journal' then
  select coalesce(jsonb_agg(to_jsonb(a)),'[]'::jsonb) into recent from (select title,excerpt from public.ootd_journal_articles order by created_at desc limit 20)a;
 else
  recent:=ootd_private.content_recent(j.slot,jsonb_build_array(src->>'old'));
 end if;
 update public.ootd_draft_refresh_jobs set claimed_at=now() where id=j.id;
 return (src-'snapshot'-'old')||jsonb_build_object('content_plan',plan,'recent',recent,'refresh_job',j.id);
end $claim$;
revoke all on function public.ootd_draft_refresh_claim(uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.ootd_draft_refresh_claim(uuid,text) to service_role;

-- All validated replacement content first lives in the private candidate ledger.
-- Media-dependent editorial/Journal candidates are not installed by this worker.
create function public.ootd_draft_refresh_finish(run_ticket uuid,output jsonb,ai_provider text,reason_code text) returns boolean language plpgsql security invoker set search_path='' as $finish$
declare j public.ootd_draft_refresh_jobs%rowtype; src jsonb; body text; topic text; valid boolean:=false;
begin
 select * into j from public.ootd_draft_refresh_jobs where ticket=run_ticket and state='generating' and claimed_at is not null for update;
 if not found then return false;end if;
 src:=ootd_private.refresh_source(j.kind,j.target);
 if src is null or src->>'snapshot' is distinct from j.snapshot then update public.ootd_draft_refresh_jobs set state='cancelled',ticket=null,finished_at=now(),reason='source_changed' where id=j.id;return false;end if;
 body:=output->>'caption';topic:=output->>'topic';
 if j.kind='commercial' then valid:=length(body) between 20 and 1800 and body!~*'(https?://|www\.)' and body~*'(^|[[:space:]])#afiliasi($|[[:space:]])';
 elsif j.kind='editorial' then valid:=length(body) between 60 and 600 and body!~*'(https?://|www\.|#)';
 elsif j.kind='threads' then
  valid:=length(body) between 40 and 500 and length(topic) between 1 and 50 and
   (case when (src->>'commercial')::boolean then right(body,length(src->>'affiliate_url'))=src->>'affiliate_url' and body~*'#afiliasi' else body!~*'(https?://|www\.|#afiliasi)' end);
 elsif j.kind='journal' then
  valid:=length(output->>'title') between 12 and 120 and length(output->>'excerpt') between 60 and 160 and length(output->>'body') between 1200 and 10000
   and output->>'topic' in ('Inspirasi','Panduan','Padu padan','Perbandingan','Musiman')
   and (case when jsonb_typeof(output->'product_ids')='array' then (select jsonb_agg(v order by v) from jsonb_array_elements_text(output->'product_ids') v)=(select jsonb_agg(p->>'id' order by p->>'id') from jsonb_array_elements(src->'products') p) else false end)
   and ((output->>'title')||' '||(output->>'excerpt')||' '||(output->>'body'))!~*'(https?://|www\.|<[^>]+>)';
 end if;
 if output is null or not coalesce(valid,false) or ai_provider is null or ai_provider not in ('openai','gemini') then
  update public.ootd_draft_refresh_jobs set state=case when attempts<2 then 'queued' else 'failed' end,ticket=null,claimed_at=null,finished_at=case when attempts>=2 then now() else null end,reason=case when reason_code~'^[a-z0-9_]{1,80}$' then reason_code else 'candidate_invalid' end where id=j.id;return false;
 end if;
 if j.kind<>'journal' and btrim(body)=btrim(src->>'old') then
  update public.ootd_draft_refresh_jobs set state=case when attempts<2 then 'queued' else 'failed' end,ticket=null,claimed_at=null,reason='unchanged_caption',finished_at=case when attempts>=2 then now() else null end where id=j.id;return false;
 end if;
 update public.ootd_draft_refresh_jobs set state='candidate',output=ootd_draft_refresh_finish.output,provider=ai_provider,ticket=null,finished_at=now(),reason=case when j.kind in ('editorial','journal') then 'media_review_required' else null end where id=j.id;
 return true;
end $finish$;
revoke all on function public.ootd_draft_refresh_finish(uuid,jsonb,text,text) from public,anon,authenticated,service_role;
grant execute on function public.ootd_draft_refresh_finish(uuid,jsonb,text,text) to service_role;

-- Apply only safe caption changes. A ready commercial video Story asset contains
-- the source video and disclosure, not the caption. Rebind its exact revision
-- atomically only if no provider work started and all existing source gates pass.
create function public.ootd_draft_refresh_apply(target_job uuid) returns text language plpgsql security invoker set search_path='' as $apply$
declare j public.ootd_draft_refresh_jobs%rowtype; src jsonb; q public.ootd_social_queue%rowtype; t public.ootd_threads_queue%rowtype; s public.ootd_story_jobs%rowtype; new_style text; new_revision bigint;
begin
 perform pg_advisory_xact_lock(704481122::bigint);
 perform pg_advisory_xact_lock(704481124::bigint);
 perform pg_advisory_xact_lock(704481131::bigint);
 select * into j from public.ootd_draft_refresh_jobs where id=target_job and state='candidate' for update;
 if not found then return 'not_candidate';end if;
 if j.kind in ('editorial','journal') then return 'media_review_required';end if;
 if j.kind='commercial' then
  select * into q from public.ootd_social_queue where id=j.target for update;
  if not found then return 'source_changed';end if;
  if exists(select 1 from public.ootd_scheduled_caption_jobs where queue_id=q.id and state in ('queued','generating')) then return 'media_or_job_locked';end if;
  select * into s from public.ootd_story_jobs where queue_id=q.id for update;
  if found and (s.state<>'ready' or s.media_kind<>'video' or s.draft_revision<>q.revision or s.ticket is not null or s.container_id is not null or s.provider_post_id is not null or s.remote_id is not null or s.attempts<>0 or s.asset_path is null or not exists(select 1 from storage.objects o where o.bucket_id='ootd-story-media' and o.name=s.asset_path) or not ootd_private.story_source_current(s,false)) then return 'media_or_job_locked';end if;
 else
  select * into t from public.ootd_threads_queue where id=j.target for update;
  if not found then return 'source_changed';end if;
 end if;
 if j.kind='commercial' then perform 1 from public.products where id=q.product_id for share;elsif t.product_id is not null then perform 1 from public.products where id=t.product_id for share;end if;
 src:=ootd_private.refresh_source(j.kind,j.target);
 if src is null or src->>'snapshot' is distinct from j.snapshot then update public.ootd_draft_refresh_jobs set state='cancelled',reason='source_changed' where id=j.id;return 'source_changed';end if;
 if j.kind='commercial' then
  update public.ootd_social_queue set caption=j.output->>'caption' where id=q.id returning revision into new_revision;
  if s.queue_id is not null then
   update public.ootd_story_jobs set draft_revision=new_revision,updated_at=now() where queue_id=q.id returning * into s;
   if not ootd_private.story_source_current(s,false) then raise exception 'story_revision_invalid';end if;
  end if;
 else
  select case when funnel_stage='bofu' then 'direct' else 'soft' end into new_style from public.ootd_content_plans where surface='threads' and slot=t.slot;
  if t.product_id is null then new_style:=t.style;end if;
  if new_style is null then return 'plan_missing';end if;
  if exists(select 1 from public.ootd_threads_queue other where other.id<>t.id and other.state in ('queued','published','sending','uncertain') and lower(regexp_replace(other.caption,'[[:space:]]+',' ','g'))=lower(regexp_replace(j.output->>'caption','[[:space:]]+',' ','g'))) then return 'duplicate_caption';end if;
  update public.ootd_threads_queue set caption=j.output->>'caption',topic=j.output->>'topic',style=new_style,provider=j.provider,updated_at=now() where id=t.id;
 end if;
 update public.ootd_draft_refresh_jobs set state='applied',reason=null,finished_at=now() where id=j.id;
 return 'applied';
end $apply$;
revoke all on function public.ootd_draft_refresh_apply(uuid) from public,anon,authenticated,service_role;
grant execute on function public.ootd_draft_refresh_apply(uuid) to service_role;


create function ootd_private.draft_refresh_apply_ready() returns void language plpgsql security invoker set search_path='' as $ready$
declare job_id uuid; result text;
begin
 -- Only pending candidates whose media is absent or fully prepared can be
 -- retried here. Publication-facing locks and snapshot checks remain in apply.
 select j.id into job_id from public.ootd_draft_refresh_jobs j
 where j.kind in ('commercial','threads') and j.state='candidate' and j.slot>now()+interval '6 hours'
 and (j.kind='threads' or (not exists(select 1 from public.ootd_scheduled_caption_jobs c where c.queue_id=j.target and c.state in ('queued','generating'))
 and not exists(select 1 from public.ootd_story_jobs s where s.queue_id=j.target and (s.state<>'ready' or s.media_kind<>'video' or s.ticket is not null or s.attempts<>0 or s.container_id is not null or s.remote_id is not null or s.provider_post_id is not null))))
 and coalesce(j.reason,'') not in ('duplicate_caption','plan_missing','source_changed','media_or_job_locked')
 order by j.slot,j.id limit 1;
 if job_id is null then return;end if;
 result:=public.ootd_draft_refresh_apply(job_id);
 if result<>'applied' and result<>'not_candidate' then
  update public.ootd_draft_refresh_jobs set reason=result where id=job_id and state='candidate';
 end if;
end $ready$;
revoke all on function ootd_private.draft_refresh_apply_ready() from public,anon,authenticated,service_role;
grant execute on function ootd_private.draft_refresh_apply_ready() to service_role;

CREATE OR REPLACE FUNCTION ootd_private.social_schedule_drafts()
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare local_slot timestamp:=date_trunc('minute',now() at time zone 'Asia/Jakarta');
begin
 if extract(minute from local_slot)::integer%15=0 then perform ootd_private.social_prepare_window(local_slot);
 else perform ootd_private.social_schedule_minute(local_slot);end if;
 begin perform ootd_private.scheduled_caption_tick();exception when others then raise warning 'scheduled caption dispatch unavailable';end;
 begin perform ootd_private.draft_refresh_tick();exception when others then raise warning 'draft refresh dispatch unavailable';end;
 begin perform ootd_private.draft_refresh_apply_ready();exception when others then raise warning 'draft refresh apply deferred';end;
end $function$;
