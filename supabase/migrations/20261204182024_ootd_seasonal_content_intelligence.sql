
-- Editorial calendar: fixed, official and commercial occasions are distinct.
create table public.ootd_content_occasions(
 id text primary key, label text not null, event_date date not null, starts_on date not null, ends_on date not null,
 categories text[] not null, angle text not null, hashtag text, kind text not null check(kind in ('official','fixed','commercial')), source_url text,
 check(starts_on<=event_date and event_date<=ends_on),check(kind<>'official' or source_url is not null)
);
alter table public.ootd_content_occasions enable row level security;
revoke all on public.ootd_content_occasions from public,anon,authenticated,service_role;
insert into public.ootd_content_occasions values
('yearend-2026','Liburan akhir tahun','2026-12-25','2026-12-15','2027-01-02',array['atasan','bawahan','outer','tas','sepatu','dress'],'outfit perjalanan dan acara keluarga',null,'fixed',null),
('shopping-1212','12.12','2026-12-12','2026-12-05','2026-12-12','{}'::text[],'panduan memilih produk dan belanja terencana',null,'commercial',null),
('imlek-2027','Tahun Baru Imlek','2027-02-06','2027-01-24','2027-02-06',array['dress','atasan','setelan'],'padu padan busana untuk pertemuan keluarga',null,'official','https://www.kemenkopmk.go.id/index.php/node/6444'),
('lebaran-2027','Persiapan Ramadan dan Idul Fitri','2027-03-10','2027-01-28','2027-03-11',array['busana-muslim','hijab'],'modest fashion, busana silaturahmi dan persiapan Lebaran','#BajuLebaran','official','https://www.kemenkopmk.go.id/index.php/node/6444'),
('adha-2027','Idul Adha','2027-05-17','2027-05-07','2027-05-17',array['busana-muslim','hijab'],'busana santun dan praktis untuk silaturahmi',null,'official','https://www.kemenkopmk.go.id/index.php/node/6444'),
('independence-2027','Hari Kemerdekaan Indonesia','2027-08-17','2027-08-07','2027-08-17',array['atasan','bawahan','dress'],'inspirasi padu padan untuk kegiatan perayaan',null,'official','https://www.kemenkopmk.go.id/index.php/node/6444'),
('yearend-2027','Liburan akhir tahun','2027-12-25','2027-12-15','2028-01-02',array['atasan','bawahan','outer','tas','sepatu','dress'],'outfit perjalanan dan acara keluarga',null,'official','https://www.kemenkopmk.go.id/index.php/node/6444');
-- At most one web research attempt per WIB day. Only coarse topics and cited sources are retained.
create table public.ootd_content_trends(
 day date primary key, ticket uuid not null unique default gen_random_uuid(), dispatched_at timestamptz not null default now(),
 claimed_at timestamptz, finished_at timestamptz, state text not null default 'queued' check(state in ('queued','running','ready','unavailable')),
 category text check(category in ('hijab','busana-muslim','dress','atasan','bawahan','outer','tas','sepatu','setelan','aksesoris')),
 source_url text, source_date date,
 check(state<>'ready' or (category is not null and source_url is not null and source_date is not null))
);
alter table public.ootd_content_trends enable row level security;
revoke all on public.ootd_content_trends from public,anon,authenticated,service_role;
grant select,update on public.ootd_content_trends to service_role;
create function public.ootd_trend_claim(run_ticket uuid) returns date language sql security invoker set search_path='' as $$
 update public.ootd_content_trends set state='running',claimed_at=now() where ticket=run_ticket and state='queued' and dispatched_at>now()-interval '10 minutes' returning day
$$;
revoke all on function public.ootd_trend_claim(uuid) from public,anon,authenticated;
grant execute on function public.ootd_trend_claim(uuid) to service_role;
create function public.ootd_trend_finish(run_ticket uuid,theme text,source text,published date) returns boolean language plpgsql security invoker set search_path='' as $$
begin
 if theme is not null and (theme not in ('hijab','busana-muslim','dress','atasan','bawahan','outer','tas','sepatu','setelan','aksesoris') or source is null or length(source)>500 or source !~ '^https://([a-z0-9-]+[.])*(fimela[.]com|wolipop[.]detik[.]com|kompas[.]com|antaranews[.]com|femina[.]co[.]id|beautynesia[.]id)/[^[:space:]]+$' or published is null or published>(now() at time zone 'Asia/Jakarta')::date or published<(now() at time zone 'Asia/Jakarta')::date-14) then return false;end if;
 update public.ootd_content_trends set state=case when theme is null then 'unavailable' else 'ready' end,category=theme,source_url=case when theme is null then null else source end,source_date=case when theme is null then null else published end,finished_at=now() where ticket=run_ticket and state='running' and claimed_at>now()-interval '5 minutes';
 return found;
end $$;
revoke all on function public.ootd_trend_finish(uuid,text,text,date) from public,anon,authenticated;
grant execute on function public.ootd_trend_finish(uuid,text,text,date) to service_role;
create function ootd_private.content_trend_tick() returns void language plpgsql security invoker set search_path='' as $$
declare t uuid;
begin
 if not pg_try_advisory_xact_lock(704481129::bigint) then return;end if;
 update public.ootd_content_trends set state='unavailable',finished_at=now() where state in ('queued','running') and dispatched_at<now()-interval '10 minutes';
 delete from public.ootd_content_trends where day<(now() at time zone 'Asia/Jakarta')::date-30;
 insert into public.ootd_content_trends(day) values((now() at time zone 'Asia/Jakarta')::date) on conflict(day) do nothing returning ticket into t;
 if t is not null then
 perform net.http_post(url:='https://iwpnvfoyjxhgaiegnaza.supabase.co/functions/v1/ootd-caption',headers:=jsonb_build_object('Content-Type','application/json','x-ootd-trend-ticket',t::text),body:='{}'::jsonb,timeout_milliseconds:=90000);
 end if;
end $$;
revoke all on function ootd_private.content_trend_tick() from public,anon,authenticated,service_role;
-- Every day 03:50 WIB; no repeated web calls on failures.
select cron.schedule('ootd-content-trends','50 20 * * *','select ootd_private.content_trend_tick()');
create function ootd_private.content_context(for_day date) returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('day',for_day,
 'occasion',(select jsonb_build_object('id',e.id,'label',e.label,'event_date',e.event_date,'angle',e.angle,'categories',e.categories,'kind',e.kind,'source_url',e.source_url) from public.ootd_content_occasions e where for_day between e.starts_on and e.ends_on order by case when e.id like 'lebaran-%' then 0 else 1 end,e.event_date,e.id limit 1),
 'next',(select jsonb_build_object('label',e.label,'starts_on',e.starts_on,'event_date',e.event_date,'source_url',e.source_url) from public.ootd_content_occasions e where e.starts_on>for_day order by e.starts_on,e.id limit 1),
 'trend',(select jsonb_build_object('category',t.category,'source_url',t.source_url,'source_date',t.source_date,'checked_on',t.day) from public.ootd_content_trends t where t.state='ready' and t.day between for_day-3 and for_day and t.source_date>=for_day-14 order by t.day desc limit 1),
 'last_research',(select jsonb_build_object('day',t.day,'state',t.state) from public.ootd_content_trends t order by t.day desc limit 1))
$$;
revoke all on function ootd_private.content_context(date) from public,anon,authenticated,service_role;
create function public.ootd_content_context(for_day date) returns jsonb language sql stable security definer set search_path='' as $$
 select ootd_private.content_context(for_day)
$$;
revoke all on function public.ootd_content_context(date) from public,anon,authenticated;
grant execute on function public.ootd_content_context(date) to service_role;
create function ootd_private.content_priority(category_slug text,for_day date) returns integer language sql stable security invoker set search_path='' as $$
 select case when exists(select 1 from public.ootd_content_occasions e where for_day between e.starts_on and e.ends_on and category_slug=any(e.categories)) then 10
 when category_slug=ootd_private.content_context(for_day)->'trend'->>'category' then 1 else 0 end
$$;
revoke all on function ootd_private.content_priority(text,date) from public,anon,authenticated,service_role;
create function ootd_private.season_hashtag(target uuid,for_day date) returns text language sql stable set search_path='' as $$
 select e.hashtag from public.ootd_content_occasions e join public.products p on p.id=target join public.categories c on c.id=p.category_id where for_day between e.starts_on and e.ends_on and e.hashtag is not null and c.slug=any(e.categories) order by e.event_date limit 1
$$;
revoke all on function ootd_private.season_hashtag(uuid,date) from public,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION ootd_private.social_schedule_minute(local_slot timestamp without time zone)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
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
    insert into public.ootd_social_queue(platform,slot,product_id,product_name,caption,affiliate_url,content_kind,media_paths)
     values(target,utc_slot,picked.id,picked.name,case when coalesce(saved_caption,'') ilike '%#afiliasi%' then saved_caption else coalesce(nullif(saved_caption,''),picked.name||E'\n'||coalesce(picked.note,''))||E'\n\n#afiliasi' end,picked.affiliate_url,chosen,paths) on conflict(platform,slot) do nothing;
    get diagnostics n=row_count;
    if n>0 then insert into public.ootd_social_events(event) values('draft_created');end if;
    exit;
  end loop;
 end loop;
end $function$
;
CREATE OR REPLACE FUNCTION public.ootd_threads_plan_tick()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare cfg public.ootd_threads_strategy%rowtype; planned record; p public.products%rowtype; sty text; j public.ootd_threads_queue%rowtype; t uuid; path text; kind text; local_now timestamp:=now() at time zone 'Asia/Jakarta';
begin
 if not pg_try_advisory_xact_lock(704481124::bigint) then return;end if;
 update public.ootd_threads_queue set state='failed',error_code='generation_window_expired',updated_at=now() where state='generating' and (slot<=now() or (generation_attempts>=2 and generation_started_at<now()-interval '5 minutes'));
 select * into cfg from public.ootd_threads_strategy where id;
 if not cfg.enabled or not exists(select 1 from public.ootd_threads_connection where id and state='valid' and expires_at>now()) then return;end if;
 for planned in select d.day::date as day,s.idx::integer as idx,(d.day::date+s.t::time) at time zone 'Asia/Jakarta' as slot from generate_series(date_trunc('day',local_now),date_trunc('day',local_now+interval '24 hours'),interval '1 day') d(day) cross join unnest(cfg.times) with ordinality s(t,idx) where (d.day::date+s.t::time)>local_now+interval '2 minutes' and (d.day::date+s.t::time)<=local_now+interval '24 hours' order by 3 loop
  if exists(select 1 from public.ootd_threads_queue where slot=planned.slot) then continue;end if;
  sty:=public.ootd_threads_style(planned.day,planned.idx,cardinality(cfg.times));
  if sty in ('soft','direct') then
   select pr.* into p from public.products pr where pr.status='active' and pr.deleted_at is null and pr.affiliate_url~'^https://' order by case when extract(isodow from planned.day) not in (1,4) then ootd_private.content_priority((select c.slug from public.categories c where c.id=pr.category_id),planned.day) else 0 end desc, (select max(q.slot) from public.ootd_threads_queue q where q.product_id=pr.id and q.state not in ('failed','cancelled')) nulls first,pr.created_at desc,pr.id limit 1;
   if not found then continue;end if;
   path:=null;kind:='text';
   -- Prefer the dedicated AI social cover, then a current ready original photo.
   select v into path from unnest(coalesce(public.ootd_cover_social_media(p.id,'photo'),array[]::text[])) v where public.ootd_social_media_resolve('fashion-images',v,'feed') is not null limit 1;
   if path is null then select i.url into path from public.product_images i where i.product_id=p.id and coalesce(i.alt,'') not like 'Visual AI:%' and public.ootd_social_media_resolve('fashion-images',i.url,'feed') is not null order by i.position,i.id limit 1;end if;
   if path is not null then kind:='photo';end if;
   insert into public.ootd_threads_queue(slot,product_id,product_name,affiliate_url,caption,topic,content_kind,media_paths,state,source,style) values(planned.slot,p.id,p.name,p.affiliate_url,'Menyiapkan caption','OOTD Indonesia',kind,case when path is null then array[]::text[] else array[path] end,'generating','auto',sty) on conflict(slot) do nothing;
  else
   insert into public.ootd_threads_queue(slot,product_name,affiliate_url,caption,topic,content_kind,state,source,style) values(planned.slot,'Inspirasi fashion','','Menyiapkan caption','OOTD Indonesia','text','generating','auto',sty) on conflict(slot) do nothing;
  end if;
 end loop;
 select * into j from public.ootd_threads_queue where state='generating' and source='auto' and generation_attempts<2 and slot>now() and (dispatched_at is null or dispatched_at<now()-interval '5 minutes') order by slot limit 1 for update skip locked;
 if not found then return;end if;
 t:=gen_random_uuid();
 update public.ootd_threads_queue set ticket=t,dispatched_at=now(),generation_started_at=null,generation_attempts=generation_attempts+1,updated_at=now() where id=j.id;
 perform net.http_post(url:='https://iwpnvfoyjxhgaiegnaza.supabase.co/functions/v1/ootd-caption',headers:=jsonb_build_object('Content-Type','application/json','x-ootd-threads-generation-ticket',t::text),body:='{}'::jsonb,timeout_milliseconds:=90000);
end $function$
;
CREATE OR REPLACE FUNCTION ootd_private.normalize_social_hashtags()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare tags text[]; bank text[]; body text; seasonal text;
begin
 if new.state='deleted' or new.product_id is null then new.comment_hashtags:='{}';return new;end if;
 tags:=public.ootd_fashion_tags(new.product_id);
 if tags is null then return new;end if;
 seasonal:=ootd_private.season_hashtag(new.product_id,(new.slot at time zone 'Asia/Jakarta')::date);
 if seasonal is not null then tags[2]:=seasonal;end if;
 body:=btrim(regexp_replace(coalesce(new.caption,''),'#[[:alnum:]_]+','','g'),E' \t\r\n');
 body:=regexp_replace(body,'[ \t]+(\r?\n|$)','\1','g');
 if body='' then body:=new.product_name;end if;
 if new.platform like 'instagram_%' then
  body:=btrim(regexp_replace(body,'https?://[^[:space:]]+','','gi'),E' \t\r\n');
  if body='' then body:=new.product_name;end if;
  if body !~* '\mlink[[:space:]]+(yang[[:space:]]+ada[[:space:]]+)?di[[:space:]]+bio\M' then body:=body||E'\n\nCek produknya melalui link di bio.';end if;
  bank:=public.ootd_comment_tags(new.product_id);
  new.comment_hashtags:=case when seasonal is null then coalesce(bank[1:3],'{}') else array[seasonal]||coalesce(bank[1:2],'{}') end;new.caption:=body||E'\n\n'||tags[3]||' #afiliasi';
 else
  new.comment_hashtags:='{}';new.caption:=body||E'\n\n'||array_to_string(tags,' ')||' #afiliasi';
 end if;
 return new;
end $function$
;
CREATE OR REPLACE FUNCTION ootd_private.fashion_tags(product_name text, category_slug text)
 RETURNS text[]
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO ''
AS $function$
declare name text:=lower(coalesce(product_name,'')); cat text:=lower(coalesce(category_slug,'')); primary_tag text; secondary_tag text;
begin
 if cat='busana-muslim' and name ~ '\m(gamis|dress|setelan|abaya|kaftan|koko)\M' then
  primary_tag:=case when name~'\m(gamis)\M' then '#Gamis' when name~'\m(abaya)\M' then '#Abaya' when name~'\m(kaftan)\M' then '#Kaftan' when name~'\m(koko)\M' then '#BajuKoko' else '#BusanaMuslim' end;secondary_tag:=case when primary_tag='#BusanaMuslim' then '#ModestFashion' else '#BusanaMuslim' end;
 elsif name ~ '\m(pashmina|pasmina)\M' then primary_tag:='#Pashmina';secondary_tag:='#Hijab';
 elsif name ~ '\m(bergo)\M' then primary_tag:='#Bergo';secondary_tag:='#Hijab';
 elsif name ~ '\m(khimar)\M' then primary_tag:='#Khimar';secondary_tag:='#Hijab';
 elsif name ~ '\m(jilbab|kerudung)\M' then primary_tag:='#Jilbab';secondary_tag:='#Hijab';
 elsif name ~ '\m(gamis)\M' then primary_tag:='#Gamis';secondary_tag:='#BusanaMuslim';
 elsif name ~ '\m(abaya)\M' then primary_tag:='#Abaya';secondary_tag:='#BusanaMuslim';
 elsif name ~ '\m(kaftan)\M' then primary_tag:='#Kaftan';secondary_tag:='#BusanaMuslim';
 elsif name ~ '\m(koko)\M' then primary_tag:='#BajuKoko';secondary_tag:='#BusanaMuslim';
 elsif name ~ '\m(blouse|blus)\M' then primary_tag:='#Blouse';secondary_tag:='#Atasan';
 elsif name ~ '\m(kemeja|shirt)\M' then primary_tag:='#Kemeja';secondary_tag:='#Atasan';
 elsif name ~ '\m(tunik)\M' then primary_tag:='#Tunik';secondary_tag:='#Atasan';
 elsif name ~ '\m(kulot)\M' then primary_tag:='#Kulot';secondary_tag:='#Bawahan';
 elsif name ~ '\m(jeans)\M' then primary_tag:='#Jeans';secondary_tag:='#Bawahan';
 elsif name ~ '\m(rok|skirt)\M' then primary_tag:='#Rok';secondary_tag:='#Bawahan';
 elsif name ~ '\m(cardigan)\M' then primary_tag:='#Cardigan';secondary_tag:='#Outer';
 elsif name ~ '\m(blazer)\M' then primary_tag:='#Blazer';secondary_tag:='#Outer';
 elsif name ~ '\m(sneakers)\M' then primary_tag:='#Sneakers';secondary_tag:='#Sepatu';
 elsif name ~ '\m(sandal)\M' then primary_tag:='#Sandal';secondary_tag:='#AlasKaki';
 elsif name ~ '\m(tote)\M' then primary_tag:='#ToteBag';secondary_tag:='#Tas';
 else
  primary_tag:=case cat when 'busana-muslim' then '#BusanaMuslim' when 'hijab' then '#Hijab' when 'dress' then '#Dress' when 'atasan' then '#Atasan' when 'bawahan' then '#Bawahan' when 'outer' then '#Outer' when 'setelan' then '#Setelan' when 'tas' then '#Tas' when 'sepatu' then '#Sepatu' when 'aksesoris' then '#Aksesoris' else null end;
  if primary_tag is null then primary_tag:='#'||left(regexp_replace(split_part(btrim(coalesce(product_name,'')),' ',1),'[^[:alnum:]_]','','g'),40);end if;
  if primary_tag='#' or lower(primary_tag) in ('#ootd','#fashionindonesia','#afiliasi','#inspirasiootd') then primary_tag:='#Fashion';end if;
  secondary_tag:=case cat when 'hijab' then '#InspirasiHijab' when 'busana-muslim' then '#ModestFashion' else '#InspirasiOOTD' end;
 end if;
 return array['#OOTD','#FashionIndonesia',primary_tag,secondary_tag];
end $function$
;
CREATE OR REPLACE FUNCTION ootd_private.intelligence_snapshot()
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 with bounds as (select now() as t,now()+interval '72 hours' as until,(now() at time zone 'Asia/Jakarta')::date as d),
 cfg as (select * from public.ootd_social_settings where id),
 schedule_times as (
  select distinct dates.day::date+times.tm::time as local_slot
  from cfg c cross join bounds b
  cross join lateral generate_series(date_trunc('day',b.t at time zone 'Asia/Jakarta'),date_trunc('day',b.until at time zone 'Asia/Jakarta'),interval '1 day') dates(day)
  cross join lateral (
   select unnest(c.times) as tm where c.calendar is null and extract(isodow from dates.day)::integer=any(c.days)
   union
   select v->>'time' from jsonb_array_elements(coalesce(c.calendar->'dates'->to_char(dates.day,'YYYY-MM-DD'),c.calendar->'weekly'->extract(isodow from dates.day)::text,'[]'::jsonb)) v where c.calendar is not null
  ) times
  where times.tm~'^([01][0-9]|2[0-3]):[0-5][0-9]$'
  and (dates.day::date+times.tm::time) at time zone 'Asia/Jakarta'>=b.t and (dates.day::date+times.tm::time) at time zone 'Asia/Jakarta'<b.until
 ),
 expected as (
  select s.local_slot at time zone 'Asia/Jakarta' as slot,r->>'channel' as channel,r->>'kind' as kind
  from cfg c cross join schedule_times s cross join lateral ootd_private.social_calendar_slots(c,s.local_slot) r
 ),
 upcoming as (
  select q.*,case
   when q.content_kind='text' then cardinality(q.media_paths)=0 and length(btrim(q.caption))>0
   when cardinality(q.media_paths)=0 then false
   else not exists (
    select 1 from unnest(q.media_paths) x(path)
    left join public.product_images i on i.product_id=q.product_id and i.url=x.path
    cross join lateral (select public.ootd_cover_social_media(q.product_id,q.content_kind) as paths) v
    where public.ootd_social_media_resolve(case when q.content_kind='reels' then 'product-videos' else 'fashion-images' end,
     case when q.content_kind='photo' and coalesce(i.alt,'') like 'Visual AI:%' and cardinality(v.paths)=1 then v.paths[1] else x.path end,
     case when q.content_kind='reels' then 'reels' else 'feed' end) is null
   ) and length(btrim(q.caption))>0 end as media_ready
  from public.ootd_social_queue q cross join bounds b
  left join public.ootd_social_publications p on p.queue_id=q.id
  where not q.editorial and q.state='draft' and q.archived_at is null and q.slot>=b.t and q.slot<b.until
  and (p.state is null or p.state in ('queued','preparing','retry','sending','submitted'))
  and exists(select 1 from public.products pr where pr.id=q.product_id and pr.deleted_at is null and pr.status='active' and pr.affiliate_url=q.affiliate_url)
 ),
 traffic as (select a.* from public.ootd_traffic_daily a cross join bounds b where a.day between b.d-29 and b.d),
 top_products as (
  select p.id,p.name,coalesce(sum(t.views),0)::bigint as views,coalesce(sum(t.purchase_clicks),0)::bigint as clicks
  from traffic t join public.products p on p.id=t.product_id where p.deleted_at is null group by p.id,p.name order by clicks desc,views desc,p.id limit 10
 ),
 sources as (select source,sum(views)::bigint as views,sum(purchase_clicks)::bigint as clicks from traffic group by source order by clicks desc,views desc,source),
 daily as (select day,sum(views)::bigint as views,sum(purchase_clicks)::bigint as clicks from traffic group by day order by day),
 storage_usage as (select bucket_id as bucket,count(*) as files,coalesce(sum(case when metadata->>'size'~'^[0-9]+$' then (metadata->>'size')::bigint else 0 end),0)::bigint as bytes from storage.objects group by bucket_id),
 publication_counts as (select platform,state,count(*) as total from public.ootd_social_publications cross join bounds b where slot>=b.t-interval '7 days' group by 1,2),
 recent_errors as (
  select channel,code,slot from (
   select platform as channel,error_code as code,slot from public.ootd_social_publications where state in ('failed','uncertain') and error_code is not null
   union all select 'Facebook branding',error_code,slot from public.ootd_facebook_editorial_jobs where state='failed' and error_code is not null
   union all select 'Threads',error_code,slot from public.ootd_threads_queue where state in ('failed','uncertain') and error_code is not null
  ) errs cross join bounds b where slot>=b.t-interval '7 days' order by slot desc limit 12
 )
 select jsonb_build_object(
  'as_of',(select t from bounds),
  'seasonal',ootd_private.content_context((select d from bounds)),
  'ai',(select jsonb_build_object('day',day,'gemini_calls',daily_count,'blocked_until',blocked_until) from public.ootd_ai_global_budget where id),
  'jobs',coalesce((select jsonb_agg(jsonb_build_object('name',j.jobname,'active',j.active,'last_status',r.status,'last_run',r.start_time) order by j.jobname) from cron.job j left join lateral (select d.status,d.start_time from cron.job_run_details d where d.jobid=j.jobid order by d.start_time desc limit 1) r on true where j.jobname like 'ootd-%'),'[]'::jsonb),
  'cover',(select jsonb_build_object('failed_7d',count(*) filter(where state='failed' and updated_at>=now()-interval '7 days'),'published_7d',count(*) filter(where state='published' and updated_at>=now()-interval '7 days')) from public.ootd_cover_jobs),
  'horizon_hours',72,
  'meta',jsonb_build_object(
   'enabled',(select enabled from cfg),'publisher_enabled',(select enabled_since is not null from public.ootd_social_publish_control where id),
   'cooldown',coalesce((select (calendar->>'cooldown')::int from cfg),1),
   'expected',(select count(*) from expected),
   'prepared',(select count(*) from upcoming),
   'media_ready',(select count(*) from upcoming where media_ready),
   'unfilled',(select count(*) from expected e where not exists(select 1 from upcoming q where q.slot=e.slot and split_part(q.platform,'_',1)=e.channel and (e.kind='auto' or e.kind=q.content_kind))),
   'connection',(select jsonb_build_object('state',state,'checked_at',checked_at,'expires_at',expires_at,'data_expires_at',data_expires_at) from public.ootd_social_connection where id)),
  'editorial',(select jsonb_build_object('enabled',e.enabled,'ready',count(j.slot) filter(where j.state='ready'),'generating',count(j.slot) filter(where j.state='generating'),'failed',count(j.slot) filter(where j.state='failed')) from public.ootd_facebook_editorial_settings e cross join bounds b left join public.ootd_facebook_editorial_jobs j on j.slot>=b.t and j.slot<b.until where e.id group by e.enabled),
  'threads',jsonb_build_object('connection',(select jsonb_build_object('state',state,'enabled',enabled,'expires_at',expires_at,'checked_at',checked_at) from public.ootd_threads_connection where id),'queued',(select count(*) from public.ootd_threads_queue cross join bounds b where slot>=b.t and slot<b.until and state='queued'),'published_7d',(select count(*) from public.ootd_threads_queue cross join bounds b where state='published' and slot>=b.t-interval '7 days'),'measured_24h',(select count(*) from public.ootd_threads_insights where day_one is not null)),
  'publication_7d',coalesce((select jsonb_agg(to_jsonb(x) order by x.platform,x.state) from publication_counts x),'[]'::jsonb),
  'errors',coalesce((select jsonb_agg(to_jsonb(x) order by x.slot desc) from recent_errors x),'[]'::jsonb),
  'storage',coalesce((select jsonb_agg(to_jsonb(x) order by x.bytes desc) from storage_usage x),'[]'::jsonb),
  'drive',(select jsonb_build_object('total',count(*),'synced',count(*) filter(where revision=synced_revision),'errors',count(*) filter(where last_error is not null)) from public.ootd_drive_queue),
  'market',jsonb_build_object('active_products',(select count(*) from public.products where status='active' and deleted_at is null),'unavailable_checks',(select count(*) from public.ootd_market_recommendations where state='unavailable'),'last_check',(select max(checked_at) from public.ootd_market_recommendations)),
  'traffic',jsonb_build_object('days',30,'views',coalesce((select sum(views) from traffic),0),'clicks',coalesce((select sum(purchase_clicks) from traffic),0),'product_views',coalesce((select sum(views) from traffic where product_id<>'00000000-0000-0000-0000-000000000000'),0),'first_day',(select min(day) from traffic),'products',coalesce((select jsonb_agg(to_jsonb(x) order by x.clicks desc,x.views desc,x.id) from top_products x),'[]'::jsonb),'sources',coalesce((select jsonb_agg(to_jsonb(x) order by x.clicks desc,x.views desc,x.source) from sources x),'[]'::jsonb),'daily',coalesce((select jsonb_agg(to_jsonb(x) order by x.day) from daily x),'[]'::jsonb))
 )
$function$
;

