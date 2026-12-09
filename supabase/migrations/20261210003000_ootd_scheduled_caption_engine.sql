-- Scheduled commercial captions: independent, bounded preparation, never public sending.
create table public.ootd_scheduled_caption_jobs(
 queue_id uuid primary key references public.ootd_social_queue(id) on delete cascade,
 draft_revision bigint not null,
 state text not null default 'queued' check(state in ('queued','generating','ready','fallback','cancelled')),
 attempts integer not null default 0 check(attempts between 0 and 2),
 ticket uuid unique, dispatched_at timestamptz, claimed_at timestamptz,
 provider text check(provider in ('openai','gemini')),
 product_version timestamptz, reason text check(reason is null or reason~'^[a-z0-9_]{1,80}$'),
 created_at timestamptz not null default now(), finished_at timestamptz
);
alter table public.ootd_scheduled_caption_jobs enable row level security;
revoke all on public.ootd_scheduled_caption_jobs from public,anon,authenticated,service_role;
grant select,insert,update on public.ootd_scheduled_caption_jobs to service_role;
create index ootd_scheduled_caption_pending_idx on public.ootd_scheduled_caption_jobs(state,dispatched_at) where state in ('queued','generating');

create function ootd_private.scheduled_caption_tick() returns bigint language plpgsql security invoker set search_path='' as $tick$
declare j public.ootd_scheduled_caption_jobs%rowtype; request_id bigint;
begin
 if not pg_try_advisory_xact_lock(704481122::bigint) then return null;end if;
 update public.ootd_scheduled_caption_jobs c set state='cancelled',ticket=null,finished_at=now(),reason='draft_changed'
 where c.state in ('queued','generating') and not exists(select 1 from public.ootd_social_queue q where q.id=c.queue_id and q.revision=c.draft_revision and q.state='draft' and q.archived_at is null and not q.editorial);
 update public.ootd_scheduled_caption_jobs c set state='fallback',ticket=null,finished_at=now(),reason='preparation_deadline'
 where c.state in ('queued','generating') and exists(select 1 from public.ootd_social_queue q where q.id=c.queue_id and q.slot<=now()+interval '2 hours');
 update public.ootd_scheduled_caption_jobs set state=case when attempts<2 then 'queued' else 'fallback' end,ticket=null,claimed_at=null,reason='generation_timeout',finished_at=case when attempts>=2 then now() else null end
 where state='generating' and dispatched_at<now()-interval '5 minutes';
 if not exists(select 1 from public.ootd_social_settings where id and enabled) then return null;end if;
 -- At most one in-flight generation; fallback remains immediately usable.
 if exists(select 1 from public.ootd_scheduled_caption_jobs where state='generating') then return null;end if;
 select c.* into j from public.ootd_scheduled_caption_jobs c join public.ootd_social_queue q on q.id=c.queue_id
 where c.state='queued' and c.attempts<2 and q.slot>now()+interval '2 hours' and q.slot<now()+interval '72 hours'
 order by q.slot,c.queue_id limit 1 for update of c skip locked;
 if not found then return null;end if;
 update public.ootd_scheduled_caption_jobs set state='generating',attempts=attempts+1,ticket=gen_random_uuid(),dispatched_at=now(),claimed_at=null where queue_id=j.queue_id returning * into j;
 select net.http_post(url:='https://iwpnvfoyjxhgaiegnaza.supabase.co/functions/v1/ootd-caption',headers:=jsonb_build_object('Content-Type','application/json','x-ootd-scheduled-caption-ticket',j.ticket::text),body:='{}'::jsonb,timeout_milliseconds:=90000) into request_id;
 return request_id;
end $tick$;
revoke all on function ootd_private.scheduled_caption_tick() from public,anon,authenticated,service_role;
grant execute on function ootd_private.scheduled_caption_tick() to service_role;

create function public.ootd_scheduled_caption_claim(run_ticket uuid) returns jsonb language plpgsql security invoker set search_path='' as $claim$
declare j public.ootd_scheduled_caption_jobs%rowtype; q public.ootd_social_queue%rowtype; p public.products%rowtype; plan jsonb; recent jsonb; category_name text; category_slug text;
begin
 perform pg_advisory_xact_lock(704481122::bigint);
 select * into j from public.ootd_scheduled_caption_jobs where ticket=run_ticket and state='generating' and claimed_at is null and dispatched_at>now()-interval '3 minutes' for update;
 if not found then return null;end if;
 select * into q from public.ootd_social_queue where id=j.queue_id and revision=j.draft_revision and state='draft' and archived_at is null and not editorial and slot>now()+interval '2 hours' for update;
 if not found or exists(select 1 from public.ootd_social_publications where queue_id=j.queue_id) or exists(select 1 from public.ootd_story_jobs where queue_id=j.queue_id) then
  update public.ootd_scheduled_caption_jobs set state='cancelled',ticket=null,finished_at=now(),reason='draft_locked' where queue_id=j.queue_id;return null;
 end if;
 select * into p from public.products where id=q.product_id and status='active' and deleted_at is null and affiliate_url=q.affiliate_url;
 if not found then update public.ootd_scheduled_caption_jobs set state='cancelled',ticket=null,finished_at=now(),reason='product_changed' where queue_id=j.queue_id;return null;end if;
 select jsonb_build_object('stage',funnel_stage,'angle',angle,'topic',topic) into plan from public.ootd_content_plans where surface=q.platform and slot=q.slot and commercial;
 if plan is null then update public.ootd_scheduled_caption_jobs set state='fallback',ticket=null,finished_at=now(),reason='plan_missing' where queue_id=j.queue_id;return null;end if;
 select name,slug into category_name,category_slug from public.categories where id=p.category_id;
 select coalesce(jsonb_agg(c.caption),'[]'::jsonb) into recent from (select left(caption,600) as caption from public.ootd_social_queue where id<>q.id and state='draft' and archived_at is null and split_part(platform,'_',1)=split_part(q.platform,'_',1) and slot between q.slot-interval '14 days' and q.slot+interval '3 days' order by slot desc limit 8)c;
 recent:=ootd_private.content_recent(q.slot,recent);
 update public.ootd_scheduled_caption_jobs set claimed_at=now(),product_version=p.updated_at where queue_id=j.queue_id;
 return jsonb_build_object('platform',split_part(q.platform,'_',1),'slot',q.slot,'content_plan',plan,'recent',recent,'product_id',p.id,'category_slug',category_slug,'product',jsonb_build_object('nama',p.name,'deskripsi',left(p.note,1600),'ukuran',p.sizes,'warna',p.colors,'kategori',category_name));
end $claim$;
revoke all on function public.ootd_scheduled_caption_claim(uuid) from public,anon,authenticated,service_role;
grant execute on function public.ootd_scheduled_caption_claim(uuid) to service_role;

create function public.ootd_scheduled_caption_finish(run_ticket uuid,body text,ai_provider text,reason_code text) returns boolean language plpgsql security invoker set search_path='' as $finish$
declare j public.ootd_scheduled_caption_jobs%rowtype; q public.ootd_social_queue%rowtype;
begin
 perform pg_advisory_xact_lock(704481122::bigint);
 select * into j from public.ootd_scheduled_caption_jobs where ticket=run_ticket and state='generating' and claimed_at is not null for update;
 if not found then return false;end if;
 select * into q from public.ootd_social_queue where id=j.queue_id and revision=j.draft_revision and state='draft' and archived_at is null and not editorial and slot>now()+interval '2 hours' for update;
 if not found or exists(select 1 from public.ootd_social_publications where queue_id=j.queue_id) or exists(select 1 from public.ootd_story_jobs where queue_id=j.queue_id) or not exists(select 1 from public.products p where p.id=q.product_id and p.status='active' and p.deleted_at is null and p.affiliate_url=q.affiliate_url and p.updated_at is not distinct from j.product_version) then
  update public.ootd_scheduled_caption_jobs set state='cancelled',ticket=null,finished_at=now(),reason='draft_or_product_changed' where queue_id=j.queue_id;return false;
 end if;
 if body is null or ai_provider is null or ai_provider not in ('openai','gemini') or length(body) not between 20 and 1800 or body~*'(https?://|www\.)' or body!~*'(^|[[:space:]])#afiliasi($|[[:space:]])' then
  update public.ootd_scheduled_caption_jobs set state=case when attempts<2 then 'queued' else 'fallback' end,ticket=null,claimed_at=null,finished_at=case when attempts>=2 then now() else null end,reason=case when reason_code~'^[a-z0-9_]{1,80}$' then reason_code else 'caption_invalid' end where queue_id=j.queue_id;return false;
 end if;
 -- Caption-only update; existing revision and hashtag triggers remain authoritative.
 update public.ootd_social_queue set caption=body where id=q.id;
 update public.ootd_scheduled_caption_jobs set state='ready',ticket=null,finished_at=now(),provider=ai_provider,reason=null where queue_id=j.queue_id;
 return true;
end $finish$;
revoke all on function public.ootd_scheduled_caption_finish(uuid,text,text,text) from public,anon,authenticated,service_role;
grant execute on function public.ootd_scheduled_caption_finish(uuid,text,text,text) to service_role;
CREATE OR REPLACE FUNCTION ootd_private.social_schedule_minute(local_slot timestamp without time zone)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare cfg public.ootd_social_settings%rowtype; utc_slot timestamptz:=local_slot at time zone 'Asia/Jakarta'; r jsonb; channel text; requested text; chosen text; target text; picked record; saved_caption text; paths text[]; photos text[]; videos text[]; wanted integer; cooldown integer; n integer; manual uuid; seasonal_intro text; plan jsonb; created_id uuid; created_revision bigint;
begin
 if not pg_try_advisory_xact_lock(704481122::bigint) then return;end if;
 select * into cfg from public.ootd_social_settings where id=true;
 if not cfg.enabled then return;end if;
 cooldown:=coalesce((cfg.calendar->>'cooldown')::integer,1);
 for r in select * from ootd_private.social_calendar_slots(cfg,local_slot) loop
  channel:=r->>'channel';requested:=r->>'kind';wanted:=coalesce((r->>'photo_count')::integer,0);manual:=nullif(r->>'product_id','')::uuid;
  if channel not in ('facebook','instagram') or requested not in ('auto','photo','multi','reels','text','stories') or (requested='text' and channel<>'facebook') or (requested='stories' and channel<>'instagram') then continue;end if;
  -- Existing slots cannot be regenerated; auto has no separate target until media is selected.
  if requested='auto' and exists(select 1 from public.ootd_social_queue q where split_part(q.platform,'_',1)=channel and q.slot=utc_slot) then continue;end if;
  for picked in select p.id,p.name,p.note,p.affiliate_url,p.video_paths,p.video_path from public.products p
   where p.status='active' and p.deleted_at is null and length(coalesce(p.affiliate_url,''))>0 and (manual is null or p.id=manual)
   and (requested='reels' or not exists(select 1 from public.ootd_social_queue q where q.product_id=p.id and q.state<>'deleted' and (case when cfg.calendar is null then q.platform=channel||case when requested='reels' then '_reels' else '_feed' end else split_part(q.platform,'_',1)=channel end) and q.slot>utc_slot-make_interval(days=>cooldown) and q.slot<=utc_slot))
   order by (select max(q.slot) from public.ootd_social_queue q where q.product_id=p.id and split_part(q.platform,'_',1)=channel and q.slot<utc_slot and q.state='draft' and q.archived_at is null) asc nulls first,
   case when manual is null and extract(isodow from local_slot) not in (1,4) then ootd_private.content_priority((select c.slug from public.categories c where c.id=p.category_id),local_slot::date) else 0 end desc,md5(p.id::text||local_slot::text) loop
    select coalesce(array_agg(i.url order by i.position,i.id),'{}') into photos from public.product_images i where i.product_id=picked.id and i.url is not null and not exists(select 1 from public.ootd_social_queue q where split_part(q.platform,'_',1)=channel and i.url=any(q.media_paths));
    select coalesce(array_agg(v order by last_used asc nulls first,md5(v||local_slot::text)),'{}') into videos from (
     select distinct v,(select max(q.slot) from public.ootd_social_queue q where split_part(q.platform,'_',1)=channel and q.slot<utc_slot and q.state='draft' and q.archived_at is null and v=any(q.media_paths)) as last_used
     from unnest(coalesce(nullif(picked.video_paths,'{}'),case when picked.video_path is not null then array[picked.video_path] else '{}'::text[] end)) x(v)
     where exists(select 1 from storage.objects o where o.bucket_id='product-videos' and o.name=v)
     and not exists(select 1 from public.ootd_social_queue q where split_part(q.platform,'_',1)=channel and q.state='draft' and q.archived_at is null and q.slot>utc_slot-interval '6 hours' and q.slot<utc_slot and v=any(q.media_paths))
    ) candidates;
    chosen:=requested;
    if chosen='auto' then chosen:=case when cardinality(videos)>0 then 'reels' when cardinality(photos)>1 then 'multi' when cardinality(photos)>0 then 'photo' else null end;end if;
    paths:=null;
    if chosen='photo' and cardinality(photos)>0 then paths:=photos[1:1];
    elsif chosen='multi' and cardinality(photos)>=(case when wanted=0 then 2 else greatest(wanted,2) end) then paths:=photos[1:(case when wanted=0 then 4 else least(wanted,10) end)];
    elsif chosen='reels' and cardinality(videos)>0 then paths:=videos[1:1];
    elsif chosen='stories' then if cardinality(photos)>0 then paths:=photos[1:1];elsif cardinality(videos)>0 then paths:=videos[1:1];end if;
    elsif chosen='text' then paths:='{}'::text[];end if;
    if paths is null then continue;end if;
    target:=channel||case when chosen='reels' then '_reels' when chosen='text' then '_text' when chosen='stories' then '_stories' else '_feed' end;
    if exists(select 1 from public.ootd_social_queue q where q.platform=target and q.slot=utc_slot) then exit;end if;
    saved_caption:=null;plan:=null;
    if cfg.caption_mode='stored' then select h.caption into saved_caption from public.ootd_caption_history h where h.product_id=picked.id and h.platform=channel order by h.created_at desc limit 1;end if;
    -- Explicit stored captions retain their original copy. A new fallback caption
    -- gets its strategy before generation, even when the AI provider is offline.
    if nullif(saved_caption,'') is null and target in ('facebook_reels','facebook_feed','facebook_text','instagram_reels','instagram_feed') then
     plan:=ootd_private.plan_content(target,utc_slot,true);
     saved_caption:=ootd_private.planned_product_caption(picked.name,local_slot,plan);
    end if;
    if manual is null then
     seasonal_intro:=ootd_private.seasonal_product_intro(picked.id,local_slot::date);
     if seasonal_intro is not null and coalesce(saved_caption,'') not ilike '%'||seasonal_intro||'%' then saved_caption:=seasonal_intro||E'\n\n'||coalesce(nullif(saved_caption,''),ootd_private.casual_product_caption(picked.name,local_slot));end if;
    end if;
    insert into public.ootd_social_queue(platform,slot,product_id,product_name,caption,affiliate_url,content_kind,media_paths)
     values(target,utc_slot,picked.id,picked.name,case when coalesce(saved_caption,'') ilike '%#afiliasi%' then saved_caption else coalesce(nullif(saved_caption,''),ootd_private.casual_product_caption(picked.name,local_slot))||E'\n\n#afiliasi' end,picked.affiliate_url,chosen,paths) on conflict(platform,slot) do nothing returning id,revision into created_id,created_revision;
    get diagnostics n=row_count;
    if n>0 then
     insert into public.ootd_social_events(event) values('draft_created');
     if plan is not null and utc_slot>now()+interval '2 hours' then
      insert into public.ootd_scheduled_caption_jobs(queue_id,draft_revision) values(created_id,created_revision) on conflict do nothing;
     end if;
    end if;
    exit;
  end loop;
 end loop;
end $function$;

CREATE OR REPLACE FUNCTION public.ootd_story_tick()
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE j public.ootd_story_jobs%rowtype;req bigint;
BEGIN
 IF NOT pg_try_advisory_xact_lock(704481131::bigint) THEN RETURN NULL;END IF;
 UPDATE public.ootd_story_jobs SET state='uncertain',error_code='story_send_unknown',updated_at=now() WHERE state='sending' AND updated_at<now()-interval '5 minutes';
 UPDATE public.ootd_story_jobs SET state=CASE WHEN attempts<3 THEN 'ready' ELSE 'failed' END,error_code='story_prepare_timeout',ticket=NULL,dispatched_at=NULL,updated_at=now() WHERE state='preparing' AND updated_at<now()-interval '5 minutes';
 UPDATE public.ootd_story_jobs s SET state='cancelled',error_code='story_source_unavailable',updated_at=now() WHERE state IN ('rendering','ready') AND NOT ootd_private.story_source_current(s,false);
 UPDATE public.ootd_story_jobs SET state='failed',error_code='story_render_exhausted',updated_at=now() WHERE state='rendering' AND render_attempts>=5 AND render_until<now();
 IF NOT EXISTS(SELECT 1 FROM public.ootd_story_control WHERE id AND (enabled OR facebook_enabled)) THEN RETURN NULL;END IF;
 INSERT INTO public.ootd_story_jobs(queue_id,draft_revision,slot)
 SELECT q.id,q.revision,q.slot FROM public.ootd_social_queue q JOIN public.ootd_story_control c ON c.id AND c.enabled
 JOIN public.ootd_instagram_editorial_settings e ON e.id AND e.enabled
 JOIN public.ootd_instagram_editorial_jobs x ON x.queue_id=q.id AND x.state='ready' AND x.slot=q.slot
 WHERE q.editorial AND q.platform='instagram_feed' AND q.content_kind='photo' AND q.product_id IS NULL AND q.affiliate_url='' AND q.state='draft' AND q.archived_at IS NULL
 AND q.slot>=c.enabled_since AND q.slot>now()-interval '12 hours' AND q.slot<now()+interval '72 hours'
 AND to_char(q.slot AT TIME ZONE 'Asia/Jakarta','HH24:MI')=any(e.times)
 ON CONFLICT DO NOTHING;
 INSERT INTO public.ootd_story_jobs(queue_id,draft_revision,slot,media_kind,source_video_path)
 SELECT q.id,q.revision,q.slot,'video',rendered.path
 FROM public.ootd_social_queue q JOIN public.ootd_story_control c ON c.id AND c.enabled
 JOIN public.products pr ON pr.id=q.product_id
 CROSS JOIN LATERAL (SELECT public.ootd_social_media_resolve('product-videos',q.media_paths[1],'reels') AS path) rendered
 WHERE q.platform='instagram_reels' AND NOT EXISTS(SELECT 1 FROM public.ootd_scheduled_caption_jobs cj WHERE cj.queue_id=q.id AND cj.draft_revision=q.revision AND cj.state IN ('queued','generating') AND q.slot>now()+interval '2 hours') AND q.content_kind='reels' AND NOT q.editorial AND q.state='draft'
 AND q.archived_at IS NULL AND q.slot>=c.enabled_since AND q.slot>now()-interval '12 hours' AND q.slot<now()+interval '72 hours'
 AND cardinality(q.media_paths)=1 AND q.media_paths[1]=ANY(pr.video_paths)
 AND pr.status='active' AND pr.deleted_at IS NULL AND pr.affiliate_url=q.affiliate_url AND q.caption~*'#afiliasi'
 AND rendered.path IS NOT NULL
 ON CONFLICT DO NOTHING;
 INSERT INTO public.ootd_story_jobs(queue_id,draft_revision,slot)
 SELECT q.id,q.revision,q.slot FROM public.ootd_social_queue q JOIN public.ootd_story_control c ON c.id AND c.facebook_enabled
 JOIN public.ootd_facebook_editorial_jobs x ON x.queue_id=q.id AND x.state='ready' AND x.slot=q.slot
 WHERE q.platform='facebook_feed' AND q.editorial AND q.content_kind='photo' AND q.product_id IS NULL AND q.affiliate_url=''
 AND q.state='draft' AND q.archived_at IS NULL AND q.media_paths=array[q.id::text||'.jpg']
 AND q.slot>=c.facebook_enabled_since AND q.slot>now()-interval '12 hours' AND q.slot<now()+interval '72 hours'
 ON CONFLICT DO NOTHING;
 INSERT INTO public.ootd_story_jobs(queue_id,draft_revision,slot,media_kind,source_video_path)
 SELECT q.id,q.revision,q.slot,'video',rendered.path
 FROM public.ootd_social_queue q JOIN public.ootd_story_control c ON c.id AND c.facebook_enabled
 JOIN public.products pr ON pr.id=q.product_id
 CROSS JOIN LATERAL (SELECT public.ootd_social_media_resolve('product-videos',q.media_paths[1],'reels') AS path) rendered
 WHERE q.platform='facebook_reels' AND NOT EXISTS(SELECT 1 FROM public.ootd_scheduled_caption_jobs cj WHERE cj.queue_id=q.id AND cj.draft_revision=q.revision AND cj.state IN ('queued','generating') AND q.slot>now()+interval '2 hours') AND q.content_kind='reels' AND NOT q.editorial AND q.state='draft'
 AND q.archived_at IS NULL AND q.slot>=c.facebook_enabled_since AND q.slot>now()-interval '12 hours' AND q.slot<now()+interval '72 hours'
 AND cardinality(q.media_paths)=1 AND q.media_paths[1]=ANY(pr.video_paths)
 AND pr.status='active' AND pr.deleted_at IS NULL AND pr.affiliate_url=q.affiliate_url AND q.caption~*'#afiliasi'
 AND rendered.path IS NOT NULL ON CONFLICT DO NOTHING;
 INSERT INTO public.ootd_story_jobs(queue_id,draft_revision,slot)
 SELECT q.id,q.revision,q.slot FROM public.ootd_social_queue q JOIN public.ootd_story_control c ON c.id AND c.facebook_enabled
 JOIN public.ootd_facebook_editorial_jobs x ON x.queue_id=q.id AND x.slot=q.slot AND x.state='ready'
 WHERE q.platform='facebook_text' AND q.editorial AND q.content_kind='text' AND q.product_id IS NULL AND q.affiliate_url=''
 AND q.state='draft' AND q.archived_at IS NULL AND cardinality(q.media_paths)=0
 AND char_length(q.caption) BETWEEN 60 AND 600 AND q.caption !~* '(https?://|www\\.|#)'
 AND q.slot>=c.facebook_enabled_since AND q.slot>now()-interval '12 hours' AND q.slot<now()+interval '72 hours'
 ON CONFLICT DO NOTHING;
 SELECT s.* INTO j FROM public.ootd_story_jobs s WHERE state='ready' AND attempts<3 AND (dispatched_at IS NULL OR dispatched_at<now()-interval '3 minutes')
 AND ootd_private.story_source_current(s,true) AND EXISTS(SELECT 1 FROM storage.objects o WHERE o.bucket_id='ootd-story-media' AND o.name=s.asset_path)
 ORDER BY s.slot LIMIT 1 FOR UPDATE SKIP LOCKED;
 IF NOT FOUND THEN RETURN NULL;END IF;
 UPDATE public.ootd_story_jobs SET ticket=gen_random_uuid(),dispatched_at=now(),updated_at=now() WHERE queue_id=j.queue_id RETURNING * INTO j;
 SELECT net.http_post(url:='https://iwpnvfoyjxhgaiegnaza.supabase.co/functions/v1/ootd-social',
 headers:=jsonb_build_object('Content-Type','application/json','x-ootd-story-ticket',j.ticket::text),body:='{"action":"publish_story"}'::jsonb,timeout_milliseconds:=90000) INTO req;
 RETURN req;
END $function$;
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
end $function$;
