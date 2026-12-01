-- Draf only. Keep a lightweight tombstone so a deleted slot is not recreated by cron.
alter table public.ootd_social_queue drop constraint ootd_social_queue_state_check;
alter table public.ootd_social_queue add constraint ootd_social_queue_state_check check(state in ('draft','skipped','deleted'));
alter table public.ootd_social_queue add column revision bigint not null default 0,add column edited_at timestamptz;
alter table public.ootd_social_events drop constraint ootd_social_events_event_check;
alter table public.ootd_social_events add constraint ootd_social_events_event_check check(event in ('token_saved','token_checked','disconnected','schedule_saved','draft_created','draft_skipped','draft_edited','draft_deleted','draft_restored'));
create function ootd_private.social_draft_revision() returns trigger language plpgsql set search_path='' as $$
begin new.revision:=old.revision+1;return new;end $$;
revoke all on function ootd_private.social_draft_revision() from public,anon,authenticated,service_role;
create trigger ootd_social_draft_revision before update on public.ootd_social_queue for each row execute function ootd_private.social_draft_revision();
create function ootd_private.social_draft_matches(cfg public.ootd_social_settings,q public.ootd_social_queue) returns boolean language plpgsql stable security invoker set search_path='' as $$
begin
 cfg.enabled:=true;
 return exists(select 1 from ootd_private.social_calendar_slots(cfg,q.slot at time zone 'Asia/Jakarta') r
 where r->>'channel'=split_part(q.platform,'_',1)
 and (r->>'kind'='auto' or r->>'kind'=q.content_kind)
 and (r->>'product_id' is null or r->>'product_id'=q.product_id::text)
 and (q.content_kind<>'multi' or coalesce((r->>'photo_count')::int,0)=0 or cardinality(q.media_paths)=(r->>'photo_count')::int));
end $$;
revoke all on function ootd_private.social_draft_matches(public.ootd_social_settings,public.ootd_social_queue) from public,anon,authenticated,service_role;
-- Preserve manual edits when the exact schedule still applies, including when automation is paused.
create or replace function ootd_private.social_refresh_calendar_drafts() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if (new.enabled,new.calendar,new.caption_mode,new.platforms,new.days,new.times) is distinct from (old.enabled,old.calendar,old.caption_mode,old.platforms,old.days,old.times) then
  perform pg_advisory_xact_lock(704481122::bigint);
  delete from public.ootd_social_queue q where state='draft' and slot>date_trunc('minute',now()) and (edited_at is null or not ootd_private.social_draft_matches(new,q));
  perform ootd_private.social_prepare_window(date_trunc('minute',now() at time zone 'Asia/Jakarta'));
 end if;
 return new;
end $$;
create or replace function ootd_private.social_schedule_minute(local_slot timestamp) returns void language plpgsql security invoker set search_path='' as $$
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
   and not exists(select 1 from public.ootd_social_queue q where q.product_id=p.id and q.state<>'deleted' and (case when cfg.calendar is null then q.platform=channel||case when requested='reels' then '_reels' else '_feed' end else split_part(q.platform,'_',1)=channel end) and q.slot>utc_slot-make_interval(days=>cooldown) and q.slot<=utc_slot)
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

-- Service-only mutation: serialize against scheduler/settings, reject stale edits, validate current catalog/media.
create function public.ootd_social_mutate_draft(target uuid,expected_revision bigint,operation text,new_caption text default null,new_media text[] default null) returns text language plpgsql security definer set search_path='' as $$
declare q public.ootd_social_queue%rowtype; cfg public.ootd_social_settings%rowtype; p public.products%rowtype; caption_text text; media text[]; photos text[]; videos text[]; kind text; event_name text; n integer;
begin
 perform pg_advisory_xact_lock(704481122::bigint);
 select * into q from public.ootd_social_queue where id=target for update;
 if not found or q.state='deleted' then return 'not_found';end if;
 if expected_revision is null or q.revision<>expected_revision then return 'conflict';end if;
 if operation='delete' then
  update public.ootd_social_queue set state='deleted',caption='',affiliate_url='',product_id=null,product_name='Draf dihapus',media_paths='{}' where id=q.id;
  event_name:='draft_deleted';
 elsif operation='skip' then
  if q.state<>'draft' then return 'conflict';end if;
  update public.ootd_social_queue set state='skipped' where id=q.id;event_name:='draft_skipped';
 elsif operation in ('edit','restore') then
  if operation='restore' then
   if q.state<>'skipped' or q.slot<=now() then return 'conflict';end if;
   select * into cfg from public.ootd_social_settings where id=true;
   if not cfg.enabled or not ootd_private.social_draft_matches(cfg,q) then return 'schedule_changed';end if;
  end if;
  select * into p from public.products where id=q.product_id and status='active' and deleted_at is null;
  if not found or p.affiliate_url is distinct from q.affiliate_url then return 'product_changed';end if;
  caption_text:=btrim(replace(coalesce(new_caption,q.caption),q.affiliate_url,''));
  if length(caption_text)<1 or length(caption_text)>1800 or caption_text ~* 'https?://' then return 'caption_invalid';end if;
  if caption_text not ilike '%#afiliasi%' then caption_text:=caption_text||E'\n\n#afiliasi';end if;
  media:=coalesce(new_media,q.media_paths);
  n:=cardinality(media);kind:=coalesce(q.content_kind,case when q.platform like '%reels' then 'reels' else 'photo' end);
  select coalesce(array_agg(i.url),'{}') into photos from public.product_images i where i.product_id=p.id and i.url is not null;
  videos:=coalesce(nullif(p.video_paths,'{}'),case when p.video_path is not null then array[p.video_path] else '{}'::text[] end);
  if n>10 or array_position(media,null) is not null or (select count(distinct v) from unnest(media) v)<>n
   or not ((kind='photo' and n=1 and media<@photos) or (kind='multi' and n between 2 and 10 and media<@photos) or (kind='reels' and n=1 and media<@videos) or (kind='stories' and n=1 and (media<@photos or media<@videos)) or (kind='text' and n=0))
   then return 'media_invalid';end if;
  if exists(select 1 from public.ootd_social_queue other where other.id<>q.id and other.state<>'deleted' and split_part(other.platform,'_',1)=split_part(q.platform,'_',1) and other.media_paths&&media) then return 'media_used';end if;
  if operation='restore' then
   update public.ootd_social_queue set state='draft',caption=caption_text,media_paths=media,edited_at=coalesce(edited_at,now()) where id=q.id;event_name:='draft_restored';
  else
   update public.ootd_social_queue set caption=caption_text,media_paths=media,edited_at=now() where id=q.id;event_name:='draft_edited';
  end if;
 else return 'invalid_operation';end if;
 insert into public.ootd_social_events(event) values(event_name);
 return 'ok';
end $$;
revoke all on function public.ootd_social_mutate_draft(uuid,bigint,text,text,text[]) from public,anon,authenticated;
grant execute on function public.ootd_social_mutate_draft(uuid,bigint,text,text,text[]) to service_role;
