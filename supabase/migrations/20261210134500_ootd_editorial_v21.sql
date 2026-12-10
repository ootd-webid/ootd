-- Preserve historical jobs and allow a newer engine to replace staged candidates.
alter table public.ootd_draft_refresh_jobs alter column engine_version set default '2.1';
alter table public.ootd_draft_refresh_jobs drop constraint ootd_draft_refresh_jobs_kind_target_snapshot_key;
alter table public.ootd_draft_refresh_jobs add unique(kind,target,snapshot,engine_version);
CREATE OR REPLACE FUNCTION public.ootd_draft_refresh_enqueue()
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare r record; src jsonb; n integer:=0; added integer;
begin
 perform pg_advisory_xact_lock(704481146::bigint);
 for r in
  select case when editorial then 'editorial' else 'commercial' end as kind,id,slot from public.ootd_social_queue where state='draft' and archived_at is null and (edited_at is null or (editorial and edited_at=created_at and (revision=0 or exists(select 1 from public.ootd_draft_refresh_jobs x where x.kind='editorial' and x.target=ootd_social_queue.id and x.state='applied' and x.output->>'caption'=ootd_social_queue.caption and (ootd_social_queue.content_kind='text' or x.editorial_path=ootd_social_queue.media_paths[1]))))) and slot between now()+interval '6 hours' and now()+interval '72 hours'
  union all select 'threads',id,slot from public.ootd_threads_queue where state='queued' and source='auto' and slot between now()+interval '6 hours' and now()+interval '72 hours'
  union all select 'journal',article_id,slot from public.ootd_journal_jobs where state='ready' and article_id is not null and slot between now()+interval '6 hours' and now()+interval '72 hours'
  order by 3 limit 100
 loop
  if exists(select 1 from public.ootd_draft_refresh_jobs x where x.kind=r.kind and x.target=r.id and (x.state in ('queued','generating','candidate') or (x.state='applied' and x.engine_version='2.1'))) then continue;end if;
  src:=ootd_private.refresh_source(r.kind,r.id);
  if src is null then continue;end if;
  insert into public.ootd_draft_refresh_jobs(kind,target,slot,snapshot) values(r.kind,r.id,r.slot,src->>'snapshot') on conflict do nothing;
  get diagnostics added=row_count;n:=n+added;
 end loop;
 return n;
end $function$
;
CREATE OR REPLACE FUNCTION public.ootd_draft_refresh_claim(run_ticket uuid, expected_kind text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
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
 return (src-'snapshot'-'old')||jsonb_build_object('content_plan',plan,'recent',recent,'refresh_job',j.id,'engine_version',j.engine_version);
end $function$
;
CREATE OR REPLACE FUNCTION public.ootd_draft_refresh_finish(run_ticket uuid, output jsonb, ai_provider text, reason_code text)
 RETURNS boolean
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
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
   and (case when jsonb_typeof(output->'product_ids')='array' then (case when j.engine_version='2.1' then jsonb_array_length(output->'product_ids') between 1 and 3 and (select count(distinct v) from jsonb_array_elements_text(output->'product_ids') v)=jsonb_array_length(output->'product_ids') and not exists(select 1 from jsonb_array_elements_text(output->'product_ids') v where not exists(select 1 from jsonb_array_elements(src->'products') p where p->>'id'=v)) else (select jsonb_agg(v order by v) from jsonb_array_elements_text(output->'product_ids') v)=(select jsonb_agg(p->>'id' order by p->>'id') from jsonb_array_elements(src->'products') p) end) else false end)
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
end $function$
;
CREATE OR REPLACE FUNCTION public.ootd_refresh_media_apply(target_job uuid)
 RETURNS text
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare j public.ootd_draft_refresh_jobs%rowtype; q public.ootd_social_queue%rowtype; s public.ootd_story_jobs%rowtype; a public.ootd_journal_articles%rowtype; p public.ootd_journal_jobs%rowtype; src jsonb; new_rev bigint; new_audio_rev bigint;
begin
 perform pg_advisory_xact_lock(704481122::bigint);
 perform pg_advisory_xact_lock(704481124::bigint);
 perform pg_advisory_xact_lock(704481131::bigint);
 select * into j from public.ootd_draft_refresh_jobs where id=target_job and kind in ('editorial','journal') and state='candidate' and media_state='ready' for update;
 if not found then return 'not_ready';end if;
 if j.kind='editorial' then
  select * into q from public.ootd_social_queue where id=j.target for update;
  if not found then return 'source_changed';end if;
  perform 1 from public.ootd_instagram_editorial_jobs where queue_id=q.id for update;
  perform 1 from public.ootd_facebook_editorial_jobs where queue_id=q.id for update;
  if exists(select 1 from public.ootd_instagram_editorial_jobs where queue_id=q.id and render_until>now()) or exists(select 1 from public.ootd_facebook_editorial_jobs where queue_id=q.id and render_until>now()) then return 'media_locked';end if;
  select * into s from public.ootd_story_jobs where queue_id=q.id for update;
  if found and (s.state not in ('ready','rendering') or s.media_kind<>'photo' or s.draft_revision<>q.revision or s.ticket is not null or s.attempts<>0 or s.remote_id is not null or s.container_id is not null or s.provider_post_id is not null or s.render_until>now()) then return 'media_locked';end if;
 else
  select * into p from public.ootd_journal_jobs where article_id=j.target and state='ready' for update;
  if not found then return 'source_changed';end if;
  select * into a from public.ootd_journal_articles where id=j.target for update;
  if not found then return 'source_changed';end if;
  perform 1 from public.products where id=any(a.product_ids) order by id for share;
 end if;
 src:=ootd_private.refresh_source(j.kind,j.target);
 if src is null or src->>'snapshot' is distinct from j.snapshot then update public.ootd_draft_refresh_jobs set state='cancelled',reason='source_changed' where id=j.id;return 'source_changed';end if;
 if j.kind='editorial' then
  if j.story_path is null or not exists(select 1 from storage.objects where bucket_id='ootd-story-media' and name=j.story_path) or (q.content_kind='photo' and (j.editorial_path is null or not exists(select 1 from storage.objects where bucket_id='ootd-instagram-editorial' and name=j.editorial_path))) then return 'media_missing';end if;
  update public.ootd_social_queue set caption=j.output->>'caption',media_paths=case when q.content_kind='photo' then array[j.editorial_path] else '{}'::text[] end where id=q.id returning revision into new_rev;
  update public.ootd_instagram_editorial_jobs set provider=j.provider where queue_id=q.id;
  update public.ootd_facebook_editorial_jobs set provider=j.provider where queue_id=q.id;
  update public.ootd_draft_refresh_jobs set state='applied',reason=null,finished_at=now() where id=j.id;
  if s.queue_id is not null then
   update public.ootd_story_jobs set draft_revision=new_rev,asset_path=j.story_path,state='ready',render_lease=null,render_until=null,error_code=null,updated_at=now() where queue_id=q.id returning * into s;
   if not ootd_private.story_source_current(s,false) then raise exception 'refresh_story_revision_invalid';end if;
  end if;
 else
  if j.audio_path is null or not exists(select 1 from storage.objects where bucket_id='ootd-journal-audio' and name=j.audio_path) then return 'media_missing';end if;
  if exists(select 1 from public.ootd_journal_articles other where other.id<>a.id and lower(other.title)=lower(j.output->>'title')) then return 'duplicate_title';end if;
  -- Preserve article ID, slug, product set and slot. The existing article trigger
  -- creates the next audio revision; attach the independently verified audio.
  update public.ootd_journal_articles set title=j.output->>'title',excerpt=j.output->>'excerpt',body=j.output->>'body',topic=j.output->>'topic',product_ids=case when j.engine_version='2.1' then array(select v::uuid from jsonb_array_elements_text(j.output->'product_ids') v) else a.product_ids end where id=a.id returning revision,narration_revision into new_rev,new_audio_rev;
  if new_audio_rev<>a.narration_revision+1 then raise exception 'refresh_audio_revision_invalid';end if;
  update public.ootd_journal_audio_jobs set state='ready',storage_path=j.audio_path,duration_seconds=j.audio_seconds,bytes=j.audio_bytes,model=j.audio_model,voice=j.audio_voice,lease=null,lease_until=null,error_code=null
  where article_id=a.id and article_revision=new_audio_rev and state='queued';
  if not found then raise exception 'refresh_audio_receipt_missing';end if;
  update public.ootd_journal_jobs set article_revision=new_rev,provider=j.provider,error_code=null where day=p.day;
  update public.ootd_draft_refresh_jobs set state='applied',reason=null,finished_at=now() where id=j.id;
 end if;
 return 'applied';
end $function$
;
CREATE OR REPLACE FUNCTION public.ootd_catalog_refresh_tick()
 RETURNS bigint
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare j public.ootd_catalog_refresh_jobs%rowtype; req bigint;
begin
 if not pg_try_advisory_xact_lock(704481148::bigint) then return null;end if;
 update public.ootd_catalog_refresh_jobs r set state='cancelled',ticket=null,reason='source_changed',finished_at=now()
 where r.state in ('queued','generating','candidate') and not exists(select 1 from public.products p where p.id=r.product_id and p.status='active' and p.deleted_at is null and p.updated_at=r.source_updated_at and p.name=r.source_name and coalesce(p.note,'')=r.source_note);
 update public.ootd_catalog_refresh_jobs set state=case when attempts<2 then 'queued' else 'failed' end,ticket=null,claimed_at=null,reason='generation_timeout',finished_at=case when attempts>=2 then now() end where state='generating' and dispatched_at<now()-interval '5 minutes';
 -- Wait for the draft snapshot batch before changing product timestamps.
 if exists(select 1 from public.ootd_draft_refresh_jobs where engine_version in ('2.0','2.1') and state in ('queued','generating','candidate')) or exists(select 1 from public.ootd_scheduled_caption_jobs where state='generating') then return null;end if;
 select * into j from public.ootd_catalog_refresh_jobs where state='candidate' order by created_at,product_id limit 1 for update skip locked;
 if found then
  update public.products set note=j.candidate where id=j.product_id and status='active' and deleted_at is null and updated_at=j.source_updated_at and name=j.source_name and coalesce(note,'')=j.source_note;
  if found then update public.ootd_catalog_refresh_jobs set state='applied',finished_at=now() where product_id=j.product_id;
  else update public.ootd_catalog_refresh_jobs set state='cancelled',reason='source_changed',finished_at=now() where product_id=j.product_id;end if;
  return null;
 end if;
 if exists(select 1 from public.ootd_catalog_refresh_jobs where state='generating') then return null;end if;
 select * into j from public.ootd_catalog_refresh_jobs where state='queued' and attempts<2 order by created_at,product_id limit 1 for update skip locked;
 if not found then return null;end if;
 update public.ootd_catalog_refresh_jobs set state='generating',attempts=attempts+1,ticket=gen_random_uuid(),dispatched_at=now(),claimed_at=null where product_id=j.product_id returning * into j;
 select net.http_post(url:='https://iwpnvfoyjxhgaiegnaza.supabase.co/functions/v1/ootd-caption',headers:=jsonb_build_object('Content-Type','application/json','x-ootd-catalog-refresh-ticket',j.ticket::text),body:='{}'::jsonb,timeout_milliseconds:=90000) into req;
 return req;
end $function$
;
