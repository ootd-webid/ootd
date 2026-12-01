-- NULL preserves the exact legacy schedule until an Owner saves the new calendar.
alter table public.ootd_social_settings add column calendar jsonb;
alter table public.ootd_social_settings add constraint ootd_calendar_shape check(calendar is null or (jsonb_typeof(calendar)='object' and jsonb_typeof(calendar->'weekly')='object' and jsonb_typeof(calendar->'dates')='object' and octet_length(calendar::text)<=240000 and calendar->>'cooldown' in ('1','3','7','14','30')));
alter table public.ootd_social_queue drop constraint ootd_social_queue_platform_check;
alter table public.ootd_social_queue add constraint ootd_social_queue_platform_check check(platform in ('facebook_feed','facebook_reels','facebook_text','instagram_feed','instagram_reels','instagram_stories'));
alter table public.ootd_social_queue add column content_kind text check(content_kind in ('photo','multi','reels','text','stories')),add column media_paths text[] not null default '{}' check(cardinality(media_paths)<=10);
update public.ootd_social_queue set content_kind=case when platform like '%reels' then 'reels' else 'photo' end where content_kind is null;
-- Resolve only one local minute. Date overrides (including []) win over weekly routine.
create function ootd_private.social_calendar_slots(cfg public.ootd_social_settings, local_slot timestamp) returns setof jsonb language plpgsql stable security invoker set search_path='' as $$
declare d text:=to_char(local_slot,'YYYY-MM-DD'); day text:=extract(isodow from local_slot)::text; t text:=to_char(local_slot,'HH24:MI'); r jsonb; old_platform text; channel text;
begin
 if not cfg.enabled then return;end if;
 if cfg.calendar is null then
  if not(extract(isodow from local_slot)::integer=any(cfg.days)) or not(t=any(cfg.times)) then return;end if;
  foreach old_platform in array cfg.platforms loop
   return next jsonb_build_object('time',t,'channel',split_part(old_platform,'_',1),'kind',case when old_platform like '%reels' then 'reels' else 'photo' end,'photo_count',1,'product_id',null);
  end loop;return;
 end if;
 for r in select value from jsonb_array_elements(coalesce(cfg.calendar->'dates'->d,cfg.calendar->'weekly'->day,'[]'::jsonb)) loop
  if r->>'time'<>t then continue;end if;
  if r->>'channel'='both' then
   return next r||jsonb_build_object('channel','facebook');return next r||jsonb_build_object('channel','instagram');
  else return next r;end if;
 end loop;
end $$;
revoke all on function ootd_private.social_calendar_slots(public.ootd_social_settings,timestamp) from public,anon,authenticated,service_role;
-- No network calls. Draft generation only; no backlog replay or Gemini invocation.
create function ootd_private.social_schedule_minute(local_slot timestamp) returns void language plpgsql security invoker set search_path='' as $$
declare cfg public.ootd_social_settings%rowtype; utc_slot timestamptz:=local_slot at time zone 'Asia/Jakarta'; r jsonb; channel text; requested text; chosen text; target text; picked record; saved_caption text; paths text[]; photos text[]; videos text[]; wanted integer; cooldown integer; n integer; manual uuid;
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
   and not exists(select 1 from public.ootd_social_queue q where q.product_id=p.id and (case when cfg.calendar is null then q.platform=channel||case when requested='reels' then '_reels' else '_feed' end else split_part(q.platform,'_',1)=channel end) and q.slot>utc_slot-make_interval(days=>cooldown) and q.slot<=utc_slot)
   order by (select max(q.slot) from public.ootd_social_queue q where q.product_id=p.id and split_part(q.platform,'_',1)=channel) asc nulls first,p.created_at desc,p.id loop
    select coalesce(array_agg(i.url order by i.position,i.id),'{}') into photos from public.product_images i where i.product_id=picked.id and i.url is not null and not exists(select 1 from public.ootd_social_queue q where split_part(q.platform,'_',1)=channel and i.url=any(q.media_paths));
    select coalesce(array_agg(v order by ord),'{}') into videos from unnest(coalesce(nullif(picked.video_paths,'{}'),case when picked.video_path is not null then array[picked.video_path] else '{}'::text[] end)) with ordinality as x(v,ord) where not exists(select 1 from public.ootd_social_queue q where split_part(q.platform,'_',1)=channel and v=any(q.media_paths));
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
    saved_caption:=null;
    if cfg.caption_mode='stored' then select h.caption into saved_caption from public.ootd_caption_history h where h.product_id=picked.id and h.platform=channel order by h.created_at desc limit 1;end if;
    insert into public.ootd_social_queue(platform,slot,product_id,product_name,caption,affiliate_url,content_kind,media_paths)
     values(target,utc_slot,picked.id,picked.name,case when coalesce(saved_caption,'') ilike '%#afiliasi%' then saved_caption else coalesce(nullif(saved_caption,''),picked.name||E'\n'||coalesce(picked.note,''))||E'\n\n#afiliasi' end,picked.affiliate_url,chosen,paths) on conflict(platform,slot) do nothing;
    get diagnostics n=row_count;
    if n>0 then insert into public.ootd_social_events(event) values('draft_created');end if;
    exit;
  end loop;
 end loop;
end $$;
revoke all on function ootd_private.social_schedule_minute(timestamp) from public,anon,authenticated,service_role;
create or replace function ootd_private.social_schedule_drafts() returns void language plpgsql security invoker set search_path='' as $$
begin perform ootd_private.social_schedule_minute(date_trunc('minute',now() at time zone 'Asia/Jakarta'));end $$;
