
-- Seasonal copy is an editorial suggestion, never a factual product or discount claim.
create function ootd_private.seasonal_product_intro(target uuid,for_day date) returns text language sql stable set search_path='' as $$
 select case when e.id like 'lebaran-%' then case when c.slug='hijab' then 'Inspirasi padu padan hijab untuk persiapan silaturahmi Lebaran.' else 'Inspirasi busana untuk persiapan silaturahmi Lebaran.' end
 when e.id like 'adha-%' then 'Inspirasi busana santun untuk momen silaturahmi Idul Adha.'
 when e.id like 'imlek-%' then 'Inspirasi padu padan untuk acara keluarga di momen Imlek.'
 when e.id like 'independence-%' then 'Ide padu padan busana untuk kegiatan perayaan Kemerdekaan.'
 when e.id like 'yearend-%' then 'Inspirasi outfit untuk kegiatan dan liburan akhir tahun.' end
 from public.ootd_content_occasions e join public.products p on p.id=target join public.categories c on c.id=p.category_id
 where for_day between e.starts_on and e.ends_on and c.slug=any(e.categories)
 order by case when e.id like 'lebaran-%' then 0 else 1 end,e.event_date,e.id limit 1
$$;
revoke all on function ootd_private.seasonal_product_intro(uuid,date) from public,anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION ootd_private.social_schedule_minute(local_slot timestamp without time zone)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare cfg public.ootd_social_settings%rowtype; utc_slot timestamptz:=local_slot at time zone 'Asia/Jakarta'; r jsonb; channel text; requested text; chosen text; target text; picked record; saved_caption text; paths text[]; photos text[]; videos text[]; wanted integer; cooldown integer; n integer; manual uuid; seasonal_intro text;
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
   order by case when manual is null and extract(isodow from local_slot) not in (1,4) then ootd_private.content_priority((select c.slug from public.categories c where c.id=p.category_id),local_slot::date) else 0 end desc, (select max(q.slot) from public.ootd_social_queue q where q.product_id=p.id and split_part(q.platform,'_',1)=channel) asc nulls first,p.created_at desc,p.id loop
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
    if manual is null then
     seasonal_intro:=ootd_private.seasonal_product_intro(picked.id,local_slot::date);
     if seasonal_intro is not null and coalesce(saved_caption,'') not ilike '%'||seasonal_intro||'%' then saved_caption:=seasonal_intro||E'\n\n'||coalesce(nullif(saved_caption,''),picked.name||E'\n'||coalesce(picked.note,''));end if;
    end if;
    insert into public.ootd_social_queue(platform,slot,product_id,product_name,caption,affiliate_url,content_kind,media_paths)
     values(target,utc_slot,picked.id,picked.name,case when coalesce(saved_caption,'') ilike '%#afiliasi%' then saved_caption else coalesce(nullif(saved_caption,''),picked.name||E'\n'||coalesce(picked.note,''))||E'\n\n#afiliasi' end,picked.affiliate_url,chosen,paths) on conflict(platform,slot) do nothing;
    get diagnostics n=row_count;
    if n>0 then insert into public.ootd_social_events(event) values('draft_created');end if;
    exit;
  end loop;
 end loop;
end $function$
;
CREATE OR REPLACE FUNCTION public.ootd_cover_tick()
 RETURNS bigint
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare cfg public.ootd_cover_settings%rowtype;j public.ootd_cover_jobs%rowtype;target uuid;new_id uuid;action text;req bigint;
begin
 if not pg_try_advisory_xact_lock(20261202,91) then return null;end if;
 select * into cfg from public.ootd_cover_settings where id for share;
 update public.ootd_cover_jobs set state='failed',error_code='worker_timeout',updated_at=now() where state in ('generating','processing') and updated_at<now()-interval '5 minutes';
 update public.ootd_cover_jobs set state='failed',error_code='automation_disabled',updated_at=now() where automatic and state in ('queued','generated','ready') and (not cfg.enabled or cfg.enabled_since is null or created_at<cfg.enabled_since);
 if exists(select 1 from public.ootd_cover_jobs where state in ('generating','processing')) then return null;end if;
 select * into j from public.ootd_cover_jobs where state in ('queued','generated','ready') order by created_at,id limit 1;
 if not found then
  if not cfg.enabled or cfg.enabled_since is null then return null;end if;
  select p.id into target from public.products p where p.deleted_at is null and p.status='active' and p.first_published_at>=cfg.enabled_since
   and (not exists(select 1 from public.ootd_cover_jobs x where x.product_id=p.id) or (
    (select count(*) from public.ootd_cover_jobs x where x.product_id=p.id and x.purpose='catalog_cover' and x.product_version=p.updated_at)=1
    and exists(select 1 from public.ootd_cover_jobs x where x.product_id=p.id and x.purpose='catalog_cover' and x.product_version=p.updated_at and x.automatic and x.state='failed' and x.error_code in ('fidelity_or_focus_not_confirmed','premium_quality_not_confirmed') and x.updated_at<now()-interval '15 minutes')
    and not exists(select 1 from public.ootd_cover_jobs x where x.product_id=p.id and x.state in ('queued','generating','generated','processing','ready'))
   ))
   and (select count(*) from public.product_images i where i.product_id=p.id) between 1 and 9
   and not exists(select 1 from public.product_images i where i.product_id=p.id and coalesce(i.alt,'') like 'Visual AI:%')
   order by p.first_published_at,p.id limit 1;
  if not found then return null;end if;
  new_id:=gen_random_uuid();
  begin perform public.ootd_cover_enqueue(target,new_id); exception when unique_violation or raise_exception then return null;end;
  update public.ootd_cover_jobs set automatic=true where id=new_id returning * into j;
 end if;
 if j.dispatch_at is not null and j.dispatch_at>j.updated_at and j.dispatch_at>now()-interval '3 minutes' then return null;end if;
 action:=case j.state when 'queued' then 'generate' when 'generated' then 'process' else 'apply' end;
 update public.ootd_cover_jobs set dispatch_at=clock_timestamp() where id=j.id;
 select net.http_post(url:='https://iwpnvfoyjxhgaiegnaza.supabase.co/functions/v1/ootd-cover',
 headers:=jsonb_build_object('Content-Type','application/json','apikey','sb_publishable_Ldoe9eBZqqHbVrNh6h2JSg_J9aOCemO','x-ootd-cover-job',j.id::text,'x-ootd-cover-ticket',j.internal_ticket::text),
 body:=jsonb_build_object('action',action),timeout_milliseconds:=120000) into req;
 return req;
end $function$
;

