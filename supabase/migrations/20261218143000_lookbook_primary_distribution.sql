-- Refresh editable photo drafts when a Lookbook becomes primary. The existing
-- rendition hook remains a second chance, including when a draft is locked.
create or replace function ootd_private.sync_published_lookbook() returns trigger
language plpgsql set search_path='' as $$
begin
 perform ootd_private.lookbook_reconcile_drafts(new.product_id);
 return new;
exception when others then
 raise warning 'Lookbook draft sync deferred (%)',sqlstate;
 return new;
end $$;
revoke all on function ootd_private.sync_published_lookbook() from public,anon,authenticated;
create trigger sync_published_lookbook after update of state on public.ootd_free_lookbook_jobs
 for each row when (new.state='published' and old.state is distinct from new.state)
 execute function ootd_private.sync_published_lookbook();

-- Prioritize unassigned Cloudflare covers in automatic photo slots only.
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
   and (requested='reels' or not exists(select 1 from public.ootd_social_queue q where q.product_id=p.id and q.state<>'deleted' and (case when channel='instagram' and requested='photo' then q.platform='instagram_feed' and q.content_kind='photo' and not q.editorial when cfg.calendar is null then q.platform=channel||case when requested='reels' then '_reels' else '_feed' end else split_part(q.platform,'_',1)=channel end) and q.slot>utc_slot-make_interval(days=>cooldown) and q.slot<=utc_slot))
   order by case when requested='photo' and manual is null then (
    select j.published_at from public.ootd_free_lookbook_jobs j
    join public.product_images i on i.id=j.id and i.product_id=p.id and i.position=0
    where j.product_id=p.id and j.state='published' and j.mode='cloudflare'
      and i.alt like 'Visual AI: Lookbook · %'
      and not exists (select 1 from public.ootd_social_queue used
       where used.product_id=p.id and used.platform=channel||'_feed'
       and used.state<>'deleted' and i.url=any(used.media_paths)
       and (used.archived_at is null or exists(select 1 from public.ootd_social_publications sent
         where sent.queue_id=used.id and sent.remote_id is not null)))
    order by j.published_at,j.id limit 1
   ) end asc nulls last,
   (select max(q.slot) from public.ootd_social_queue q where q.product_id=p.id and split_part(q.platform,'_',1)=channel and q.slot<utc_slot and q.state='draft' and q.archived_at is null) asc nulls first,
   case when manual is null and extract(isodow from local_slot) not in (1,4) then ootd_private.content_priority((select c.slug from public.categories c where c.id=p.category_id),local_slot::date) else 0 end desc,md5(p.id::text||local_slot::text) loop
    select coalesce(array_agg(i.url order by case when requested='photo' and manual is null and i.position=0 and exists(
      select 1 from public.ootd_free_lookbook_jobs job where job.id=i.id and job.state='published' and job.mode='cloudflare'
     ) and last_use.slot is null then 0 else 1 end,last_use.slot asc nulls first,i.position,i.id),'{}') into photos
    from public.product_images i
    left join lateral (select max(q.slot) as slot from public.ootd_social_queue q
     where q.product_id=picked.id and split_part(q.platform,'_',1)=channel and q.state<>'deleted'
      and q.archived_at is null and i.url=any(q.media_paths)) last_use on true
    where i.product_id=picked.id and i.alt like 'Visual AI: Lookbook · %'
     and (channel<>'instagram' or requested<>'photo' or i.position=0)
     and exists(select 1 from storage.objects o where o.bucket_id='fashion-images' and o.name=i.url);
    select coalesce(array_agg(v order by last_used asc nulls first,md5(v||local_slot::text)),'{}') into videos from (
     select distinct v,(select max(q.slot) from public.ootd_social_queue q where split_part(q.platform,'_',1)=channel and q.slot<utc_slot and q.state='draft' and q.archived_at is null and v=any(q.media_paths)) as last_used
     from unnest(coalesce(nullif(picked.video_paths,'{}'),case when picked.video_path is not null then array[picked.video_path] else '{}'::text[] end)) x(v)
     where exists(select 1 from storage.objects o where o.bucket_id='product-videos' and o.name=v)
     and not exists(select 1 from public.ootd_social_queue q where split_part(q.platform,'_',1)=channel and q.state='draft' and q.archived_at is null and q.slot>utc_slot-interval '6 hours' and q.slot<utc_slot and v=any(q.media_paths))
    ) candidates;
    chosen:=requested;
    if chosen='auto' then chosen:=case when cardinality(videos)>0 then 'reels' when cardinality(photos)>0 then 'photo' else null end;end if;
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

-- Backfill eligible drafts without generating extra slots.
do $$
declare item record;
begin
 for item in select distinct product_id from public.ootd_free_lookbook_jobs where state='published' and mode='cloudflare'
 loop
  perform ootd_private.lookbook_reconcile_drafts(item.product_id);
 end loop;
end $$;
