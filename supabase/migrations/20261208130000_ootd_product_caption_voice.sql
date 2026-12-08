-- Preserve the existing four-tag contract and type at index 3.
-- No update to already prepared/approved drafts or publication receipts.
create or replace function ootd_private.product_identity_tag(product_name text,primary_tag text,secondary_tag text)
returns text language plpgsql immutable set search_path='' as $$
declare result text;
begin
 select '#'||left(string_agg(initcap(word),'' order by ord),40) into result from (
  select word,ord from regexp_split_to_table(regexp_replace(coalesce(product_name,''),'[^[:alnum:] ]',' ','g'),'[[:space:]]+') with ordinality t(word,ord)
  where char_length(word)>=2 and lower(word) not in ('terbaru','kekinian','premium','viral','best','seller','original','mewah','murah','promo','diskon','super','ready','stock','fashion','model','dijamin','gratis','ongkir','terlaris','termurah','fyp','afiliasi','ootd','outfitofthedeen')
  and word !~ '^[0-9]+$' order by ord limit 5
 ) words;
 if result is null or lower(result) in (lower(primary_tag),lower(secondary_tag),'#outfitofthedeen','#afiliasi') then
  result:=left(primary_tag,40)||'Style';
  if lower(result)=lower(secondary_tag) then result:=left(primary_tag,40)||'Look';end if;
 end if;
 return result;
end $$;
revoke all on function ootd_private.product_identity_tag(text,text,text) from public,anon,authenticated,service_role;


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
 elsif name ~ '\m(mukena)\M' then primary_tag:='#Mukena';secondary_tag:='#PerlengkapanIbadah';
 elsif name ~ '\m(peci|songkok|kopiah)\M' then primary_tag:='#Peci';secondary_tag:='#BusanaMuslim';
 elsif name ~ '\m(jam tangan|watch)\M' then primary_tag:='#JamTangan';secondary_tag:='#AksesoriFashion';
 elsif name ~ '\m(celana|pants)\M' then primary_tag:='#Celana';secondary_tag:='#Bawahan';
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
 return array['#OutfitOfTheDeen',secondary_tag,primary_tag,ootd_private.product_identity_tag(product_name,primary_tag,secondary_tag)];
end $function$
;

create or replace function ootd_private.comment_tag_bank(product_name text,category_slug text)
returns text[] language plpgsql immutable set search_path='' as $$
declare base text[]:=ootd_private.fashion_tags(product_name,category_slug); attributes text[]; result text[];
begin
 select coalesce(array_agg(tag order by ord),'{}'::text[]) into attributes from (
  select left(base[3],23)||left(initcap(word),24) as tag,ord from regexp_split_to_table(regexp_replace(coalesce(product_name,''),'[^[:alnum:] ]',' ','g'),'[[:space:]]+') with ordinality t(word,ord)
  where char_length(word)>=2 and word !~ '^[0-9]+$'
  and lower(word) not in ('wanita','pria','anak','dewasa','muslim','muslimah','fashion','model','terbaru','kekinian','premium','viral','best','seller','original','mewah','murah','promo','diskon','super','ready','stock','dijamin','gratis','ongkir','terlaris','termurah','fyp','afiliasi','ootd','outfitofthedeen')
  and position(lower(word) in lower(base[3]))=0 order by ord limit 5
 ) words;
 select array_agg(tag order by first_pos) into result from (
  select min(tag) tag,min(ord) first_pos from unnest(array[base[4],base[1]]||attributes||array[base[2],left(base[3],40)||'Style',left(base[3],40)||'Look']) with ordinality t(tag,ord)
  where tag ~ '^#[[:alnum:]_]{2,50}$' and lower(tag) not in (lower(base[3]),'#afiliasi','#fyp','#viral')
  group by lower(tag) order by min(ord) limit 10
 ) distinct_tags;
 return result;
end $$;


-- Only automatic catalog fallback copy; stored and manually edited text is preserved.
create or replace function ootd_private.casual_product_caption(product_name text,local_slot timestamp without time zone)
returns text language plpgsql immutable set search_path='' as $$
declare label text; variant integer; tip text;
begin
 label:=btrim(regexp_replace(regexp_replace(regexp_replace(coalesce(product_name,''),'https?://[^[:space:]]+|www\.[^[:space:]]+|#[[:alnum:]_]+','','gi'),'\m(dijamin viral|pasti viral|terlaris|termurah|best seller|gratis ongkir|stok terbatas|diskon[[:space:]]*[0-9]+)\M','','gi'),'[[:space:]]+',' ','g'));
 label:=left(label,120);
 if label='' then label:='Pilihan fashion ini';end if;
 variant:=mod(extract(doy from local_slot)::integer+extract(hour from local_slot)::integer,4);
 tip:=case
 when label ~* '\m(gamis|abaya|kaftan|jubah)\M' then 'Coba padukan dengan hijab polos dan tas simpel.'
 when label ~* '\m(pashmina|pasmina|bergo|khimar|hijab|jilbab|kerudung)\M' then 'Kalau mau tampil simpel, coba padukan dengan atasan polos.'
 when label ~* '\m(blouse|blus|kemeja|tunik|kaos|shirt|atasan)\M' then 'Bawahan polos bisa jadi pilihan buat padu padannya.'
 when label ~* '\m(celana|kulot|rok|jeans|pants)\M' then 'Coba padukan dengan atasan yang warnanya senada.'
 else 'Cek detailnya dulu dan pilih yang cocok buat kebutuhanmu.' end;
 return case variant when 0 then label||'. '||tip when 1 then 'Lagi cari referensi outfit? Coba lihat '||label||'. '||tip when 2 then label||' bisa jadi pilihan. '||tip when 3 then 'Simpan dulu '||label||' buat referensi nanti. '||tip end;
end $$;
revoke all on function ootd_private.casual_product_caption(text,timestamp without time zone) from public,anon,authenticated,service_role;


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
  if body !~* '\mlink[[:space:]]+(yang[[:space:]]+ada[[:space:]]+)?di[[:space:]]+bio\M' then body:=body||E'\n\nCek link di bio, ya.';end if;
  bank:=public.ootd_comment_tags(new.product_id);
  new.comment_hashtags:=case when seasonal is null then coalesce(bank[1:3],'{}') else array[seasonal]||coalesce(bank[1:2],'{}') end;new.caption:=body||E'\n\n'||tags[3]||' #afiliasi';
 else
  new.comment_hashtags:='{}';new.caption:=body||E'\n\n'||array_to_string(tags,' ')||' #afiliasi';
 end if;
 return new;
end $function$
;

CREATE OR REPLACE FUNCTION ootd_private.seasonal_product_intro(target uuid, for_day date)
 RETURNS text
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select case when e.id like 'lebaran-%' then case when c.slug='hijab' then 'Lagi menyiapkan hijab buat silaturahmi Lebaran?' else 'Lagi cari outfit buat silaturahmi Lebaran?' end
 when e.id like 'adha-%' then 'Butuh ide outfit buat silaturahmi Idul Adha?'
 when e.id like 'imlek-%' then 'Lagi menyiapkan outfit buat acara keluarga saat Imlek?'
 when e.id like 'independence-%' then 'Lagi cari ide outfit buat acara Kemerdekaan?'
 when e.id like 'yearend-%' then 'Lagi menyiapkan outfit buat liburan akhir tahun?' end
 from public.ootd_content_occasions e join public.products p on p.id=target join public.categories c on c.id=p.category_id
 where for_day between e.starts_on and e.ends_on and c.slug=any(e.categories)
 order by case when e.id like 'lebaran-%' then 0 else 1 end,e.event_date,e.id limit 1
$function$
;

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
    saved_caption:=null;
    if cfg.caption_mode='stored' then select h.caption into saved_caption from public.ootd_caption_history h where h.product_id=picked.id and h.platform=channel order by h.created_at desc limit 1;end if;
    if manual is null then
     seasonal_intro:=ootd_private.seasonal_product_intro(picked.id,local_slot::date);
     if seasonal_intro is not null and coalesce(saved_caption,'') not ilike '%'||seasonal_intro||'%' then saved_caption:=seasonal_intro||E'\n\n'||coalesce(nullif(saved_caption,''),ootd_private.casual_product_caption(picked.name,local_slot));end if;
    end if;
    insert into public.ootd_social_queue(platform,slot,product_id,product_name,caption,affiliate_url,content_kind,media_paths)
     values(target,utc_slot,picked.id,picked.name,case when coalesce(saved_caption,'') ilike '%#afiliasi%' then saved_caption else coalesce(nullif(saved_caption,''),ootd_private.casual_product_caption(picked.name,local_slot))||E'\n\n#afiliasi' end,picked.affiliate_url,chosen,paths) on conflict(platform,slot) do nothing;
    get diagnostics n=row_count;
    if n>0 then insert into public.ootd_social_events(event) values('draft_created');end if;
    exit;
  end loop;
 end loop;
end $function$
;