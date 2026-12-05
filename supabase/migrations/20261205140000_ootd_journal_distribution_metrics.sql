-- Bounded, anonymous Journal events and article distribution history.
create table public.ootd_journal_metrics_daily(
 day date not null, article_id uuid not null references public.ootd_journal_articles(id),
 source text not null check(source in ('direct','facebook','instagram','threads','pinterest','whatsapp','google','other')),
 kind text not null check(kind in ('view','audio_start','audio_complete','product_click','lcp','inp_proxy','cls','audio_start_ms','audio_bytes')),
 bucket integer not null default 0 check(bucket between 0 and 10000000),
 count bigint not null default 0 check(count>=0),
 primary key(day,article_id,source,kind,bucket)
);
alter table public.ootd_journal_metrics_daily enable row level security;
revoke all on public.ootd_journal_metrics_daily from public,anon,authenticated,service_role;
create function public.ootd_record_journal_metric(event_kind text,article_slug text,channel text,product_slug text default null,measurement integer default null)
returns boolean language plpgsql security definer set search_path='' as $$
declare a public.ootd_journal_articles%rowtype; d date:=(now() at time zone 'Asia/Jakarta')::date; m timestamptz:=date_trunc('minute',now()); b public.ootd_traffic_budget%rowtype; band integer:=0;
begin
 if event_kind is null or event_kind not in ('view','audio_start','audio_complete','product_click','lcp','inp_proxy','cls','audio_start_ms','audio_bytes')
 or channel is null or channel not in ('direct','facebook','instagram','threads','pinterest','whatsapp','google','other') or article_slug is null or length(article_slug)>160 or article_slug!~'^[a-z0-9]+(-[a-z0-9]+)*$' then return false;end if;
 select * into a from public.ootd_journal_articles where slug=article_slug and status='published' and published_at<=now();
 if not found then return false;end if;
 if event_kind='product_click' then
  if product_slug is null or length(product_slug)>250 or not exists(select 1 from public.products p join public.categories c on c.id=p.category_id where p.slug=product_slug and p.id=any(a.product_ids) and p.status in ('active','soldout') and p.deleted_at is null and c.is_visible) then return false;end if;
 elsif product_slug is not null then return false;end if;
 if event_kind in ('audio_start','audio_complete','audio_start_ms','audio_bytes') and not exists(select 1 from public.ootd_journal_audio_jobs n where n.article_id=a.id and n.article_revision=a.narration_revision and n.state='ready') then return false;end if;
 if event_kind in ('lcp','inp_proxy','audio_start_ms') then
  if measurement is null or measurement<0 or measurement>120000 then return false;end if;band:=((measurement+49)/50)*50;
 elsif event_kind='cls' then
  if measurement is null or measurement<0 or measurement>10000 then return false;end if;band:=((measurement+9)/10)*10;
 elsif event_kind='audio_bytes' then
  if measurement is null or measurement<=0 or measurement>10000000 then return false;end if;band:=((measurement+9999)/10000)*10000;
 elsif measurement is not null then return false;end if;
 select * into b from public.ootd_traffic_budget where id for update;
 if not found or (b.minute_at=m and b.minute_count>=300) or (b.day=d and b.day_count>=50000) then return false;end if;
 update public.ootd_traffic_budget set minute_at=m,minute_count=case when b.minute_at=m then b.minute_count+1 else 1 end,day=d,day_count=case when b.day=d then b.day_count+1 else 1 end where id;
 insert into public.ootd_journal_metrics_daily(day,article_id,source,kind,bucket,count) values(d,a.id,channel,event_kind,band,1)
 on conflict(day,article_id,source,kind,bucket) do update set count=ootd_journal_metrics_daily.count+1;
 return true;
end $$;
revoke all on function public.ootd_record_journal_metric(text,text,text,text,integer) from public,anon,authenticated,service_role;
grant execute on function public.ootd_record_journal_metric(text,text,text,text,integer) to service_role;
create or replace function ootd_private.traffic_retention() returns void language sql security invoker set search_path='' as $$
 delete from public.ootd_traffic_daily where day<(now() at time zone 'Asia/Jakarta')::date-365;
 delete from public.ootd_journal_metrics_daily where day<(now() at time zone 'Asia/Jakarta')::date-365
$$;
create function public.ootd_journal_metrics_report(start_on date,end_on date,selected_source text default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 if auth.uid() is null or public.ootd_team_owner() is distinct from true then raise exception 'owner_required' using errcode='42501';end if;
 if start_on is null or end_on is null or start_on>end_on or end_on-start_on>89 or start_on<(now() at time zone 'Asia/Jakarta')::date-365 or end_on>(now() at time zone 'Asia/Jakarta')::date then raise exception 'invalid_range' using errcode='22023';end if;
 if selected_source is not null and selected_source not in ('direct','facebook','instagram','threads','pinterest','whatsapp','google','other') then raise exception 'invalid_source' using errcode='22023';end if;
 with events as materialized (select * from public.ootd_journal_metrics_daily t where t.day between start_on and end_on and (selected_source is null or t.source=selected_source)),
 totals as (select kind,sum(count)::bigint as n from events group by kind),
 article_counts as (select article_id,coalesce(sum(count) filter(where kind='view'),0) as views,coalesce(sum(count) filter(where kind='audio_start'),0) as starts,coalesce(sum(count) filter(where kind='audio_complete'),0) as completes,coalesce(sum(count) filter(where kind='product_click'),0) as clicks from events group by article_id),
 articles as (select a.id,a.title,a.slug,c.views,c.starts,c.completes,c.clicks from article_counts c join public.ootd_journal_articles a on a.id=c.article_id order by c.views desc,c.clicks desc,a.id limit 100),
 hist as (select kind,bucket,sum(count) as n from events where kind in ('lcp','inp_proxy','cls','audio_start_ms','audio_bytes') group by kind,bucket),
 cumulative as (select kind,bucket,sum(n) over(partition by kind order by bucket) as running,sum(n) over(partition by kind) as samples from hist),
 percentiles as (select kind,min(bucket) filter(where running>=samples*0.75) as p75,max(samples) as samples from cumulative group by kind)
 select jsonb_build_object('totals',coalesce((select jsonb_object_agg(kind,n) from totals),'{}'::jsonb),'articles',coalesce((select jsonb_agg(to_jsonb(a) order by views desc,clicks desc,id) from articles a),'[]'::jsonb),'performance',coalesce((select jsonb_object_agg(kind,jsonb_build_object('p75',p75,'samples',samples)) from percentiles),'{}'::jsonb)) into result;
 return result;
end $$;
revoke all on function public.ootd_journal_metrics_report(date,date,text) from public,anon,authenticated,service_role;
grant execute on function public.ootd_journal_metrics_report(date,date,text) to authenticated;

-- Owner-maintained distribution records. No external send is implied by planning/copying.
create table public.ootd_journal_distribution(
 id uuid primary key default gen_random_uuid(),
 article_id uuid not null references public.ootd_journal_articles(id),
 article_revision bigint not null check(article_revision>=0),
 channel text not null check(channel in ('facebook','instagram','threads')),
 slot timestamptz not null, caption text not null check(length(btrim(caption)) between 1 and 2200 and (channel<>'threads' or length(caption)<=500)),
 state text not null default 'planned' check(state in ('planned','published','failed')),
 remote_url text check(remote_url is null or (length(remote_url)<=500 and remote_url~'^https://(www\.)?(facebook\.com|instagram\.com|threads\.net|threads\.com)/[^[:space:]]+$')),
 updated_at timestamptz not null default now(),
 unique(article_id,article_revision,channel),
 check(state<>'published' or remote_url is not null)
);
create index ootd_journal_distribution_slot on public.ootd_journal_distribution(slot);
alter table public.ootd_journal_distribution enable row level security;
revoke all on public.ootd_journal_distribution from public,anon,authenticated,service_role;
grant select,insert,update on public.ootd_journal_distribution to authenticated;
create policy journal_distribution_owner_read on public.ootd_journal_distribution for select to authenticated using((select public.ootd_team_owner()));
create policy journal_distribution_owner_insert on public.ootd_journal_distribution for insert to authenticated with check((select public.ootd_team_owner()));
create policy journal_distribution_owner_update on public.ootd_journal_distribution for update to authenticated using((select public.ootd_team_owner())) with check((select public.ootd_team_owner()));
create function ootd_private.journal_distribution_guard() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_op='UPDATE' then
  if old.state='published' then raise exception 'distribution_locked';end if;
  if (new.id,new.article_id,new.article_revision,new.channel) is distinct from (old.id,old.article_id,old.article_revision,old.channel) then raise exception 'distribution_identity_locked';end if;
 end if;
 if not exists(select 1 from public.ootd_journal_articles a where a.id=new.article_id and a.revision=new.article_revision and a.status='published' and a.published_at<=now()) then raise exception 'distribution_revision_changed';end if;
 if new.state='published' and (new.remote_url is null or (new.channel='facebook' and new.remote_url!~'^https://(www\.)?facebook\.com/') or (new.channel='instagram' and new.remote_url!~'^https://(www\.)?instagram\.com/') or (new.channel='threads' and new.remote_url!~'^https://(www\.)?threads\.(net|com)/')) then raise exception 'distribution_url_invalid';end if;
 if new.state<>'published' then new.remote_url:=null;end if;
 new.updated_at:=now();return new;
end $$;
create trigger journal_distribution_guard before insert or update on public.ootd_journal_distribution for each row execute function ootd_private.journal_distribution_guard();
revoke all on function ootd_private.journal_distribution_guard() from public,anon,authenticated,service_role;

-- Canonical catalog taxonomy: specific product before generic discovery tags.
create or replace function ootd_private.fashion_tags(product_name text,category_slug text) returns text[] language plpgsql immutable set search_path='' as $$
declare name text:=lower(coalesce(product_name,'')); cat text:=lower(coalesce(category_slug,'')); primary_tag text; secondary_tag text;
begin
 if name ~ '\m(kulot)\M' and name ~ '\m(palazzo)\M' then primary_tag:='#KulotPalazzo';secondary_tag:='#PaduPadan';
 elsif name ~ '\m(mukena)\M' then primary_tag:='#Mukena';secondary_tag:='#BusanaMuslim';
 elsif name ~ '\m(peci|kopiah)\M' then primary_tag:='#Peci';secondary_tag:='#BusanaMuslim';
 elsif name ~ '\m(pashmina)\M' then primary_tag:='#Pashmina';secondary_tag:='#Hijab';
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
end $$;
create or replace function ootd_private.comment_tag_bank(product_name text,category_slug text) returns text[] language plpgsql immutable set search_path='' as $$
declare base text[]:=ootd_private.fashion_tags(product_name,category_slug); specific text[]; common text[]:=array['#OOTDIndonesia','#InspirasiOOTD','#FashionHarian','#IdeOutfit','#InspirasiFashion','#PaduPadan','#GayaSehariHari','#FashionInspiration','#OutfitInspiration','#ReferensiOutfit','#StyleIndonesia','#DailyOutfit']; result text[];
begin
 specific:=case lower(base[3])
 when '#kulotpalazzo' then array['#KulotStyle','#PaduPadanKulot','#CelanaPalazzo','#InspirasiKulot']
 when '#kulot' then array['#KulotStyle','#PaduPadanKulot','#InspirasiKulot']
 when '#mukena' then array['#MukenaTravel','#PerlengkapanSalat','#InspirasiMukena']
 when '#peci' then array['#PeciPria','#Kopiah','#BusanaMuslimPria']
 when '#bergo' then array['#HijabStyle','#BergoInstan','#InspirasiHijab','#HijabIndonesia','#HijabHarian','#OOTDHijab','#HijabFashion']
 when '#pashmina' then array['#PashminaStyle','#OOTDHijab','#InspirasiHijab','#HijabIndonesia','#HijabHarian','#HijabFashion','#GayaHijab']
 when '#khimar' then array['#KhimarStyle','#InspirasiHijab','#HijabIndonesia','#OOTDHijab','#HijabHarian','#HijabFashion']
 when '#jilbab' then array['#HijabStyle','#InspirasiHijab','#HijabIndonesia','#OOTDHijab','#HijabHarian','#HijabFashion']
 when '#gamis' then array['#GamisStyle','#OOTDMuslimah','#ModestFashion','#InspirasiGamis','#FashionMuslimah','#BusanaMuslimah']
 when '#abaya' then array['#AbayaStyle','#OOTDMuslimah','#ModestFashion','#InspirasiAbaya','#FashionMuslimah','#BusanaMuslimah']
 when '#bajukoko' then array['#KokoStyle','#FashionPria','#OOTDPria','#InspirasiBusanaPria','#ModestFashion','#GayaPria']
 when '#kaftan' then array['#KaftanStyle','#OOTDMuslimah','#ModestFashion','#InspirasiKaftan','#FashionMuslimah']
 else case lower(coalesce(category_slug,'')) when 'hijab' then array['#HijabStyle','#OOTDHijab','#HijabIndonesia','#InspirasiHijab','#HijabFashion'] when 'busana-muslim' then array['#ModestFashion','#InspirasiBusanaMuslim','#FashionMuslim','#OOTDMuslim'] when 'tas' then array['#BagStyle','#InspirasiTas','#AksesoriFashion'] when 'sepatu' then array['#ShoeStyle','#InspirasiSepatu','#AlasKakiFashion'] else array['#InspirasiGaya','#MixAndMatch','#FashionStyle'] end end;
 select array_agg(tag order by first_pos) into result from (
  select min(tag) as tag,min(ord) as first_pos from unnest(specific||common) with ordinality as a(tag,ord)
  where lower(tag) not in (select lower(v) from unnest(base||array['#afiliasi']) as b(v))
  group by lower(tag) order by min(ord) limit 20
 ) t;
 return result;
end $$;
