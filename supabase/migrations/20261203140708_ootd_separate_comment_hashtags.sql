-- Separate evergreen comment taxonomy from canonical caption tags.
create function ootd_private.comment_tag_bank(product_name text,category_slug text) returns text[] language plpgsql immutable set search_path='' as $$
declare base text[]:=ootd_private.fashion_tags(product_name,category_slug); specific text[]; common text[]:=array['#OOTDIndonesia','#InspirasiOOTD','#FashionHarian','#IdeOutfit','#InspirasiFashion','#PaduPadan','#GayaSehariHari','#FashionInspiration','#OutfitInspiration','#ReferensiOutfit','#StyleIndonesia','#DailyOutfit']; result text[];
begin
 specific:=case lower(base[3])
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
  select min(tag) as tag,min(ord) as first_pos from unnest(common[1:2]||specific||common[3:12]) with ordinality as a(tag,ord)
  where lower(tag) not in (select lower(v) from unnest(base||array['#afiliasi']) as b(v))
  group by lower(tag) order by min(ord) limit 20
 ) t;
 return result;
end $$;
revoke all on function ootd_private.comment_tag_bank(text,text) from public,anon,authenticated,service_role;
create function public.ootd_comment_tags(target uuid) returns text[] language sql stable security definer set search_path='' as $$
 select ootd_private.comment_tag_bank(p.name,c.slug) from public.products p left join public.categories c on c.id=p.category_id where p.id=target
$$;
revoke all on function public.ootd_comment_tags(uuid) from public,anon,authenticated;
grant execute on function public.ootd_comment_tags(uuid) to service_role;
create or replace function ootd_private.normalize_social_hashtags() returns trigger language plpgsql security definer set search_path='' as $$
declare tags text[]; bank text[]; body text;
begin
 if new.state='deleted' or new.product_id is null then new.comment_hashtags:='{}';return new;end if;
 tags:=public.ootd_fashion_tags(new.product_id);
 if tags is null then return new;end if;
 body:=btrim(regexp_replace(coalesce(new.caption,''),'#[[:alnum:]_]+','','g'),E' \t\r\n');
 body:=regexp_replace(body,'[ \t]+(\r?\n|$)','\1','g');
 if body='' then body:=new.product_name;end if;
 if new.platform like 'instagram_%' then
  body:=btrim(regexp_replace(body,'https?://[^[:space:]]+','','gi'),E' \t\r\n');
  if body='' then body:=new.product_name;end if;
  if body !~* '\mlink[[:space:]]+(yang[[:space:]]+ada[[:space:]]+)?di[[:space:]]+bio\M' then body:=body||E'\n\nCek produknya melalui link di bio.';end if;
  bank:=public.ootd_comment_tags(new.product_id);
  new.comment_hashtags:=coalesce(bank[1:3],'{}');new.caption:=body||E'\n\n'||tags[3]||' #afiliasi';
 else
  new.comment_hashtags:='{}';new.caption:=body||E'\n\n'||array_to_string(tags,' ')||' #afiliasi';
 end if;
 return new;
end $$;
-- Future drafts only; never edit a receipt or replay a historical post.
update public.ootd_social_queue q set caption=q.caption where q.state='draft' and q.slot>now() and q.platform like 'instagram_%' and q.product_id is not null and not exists(select 1 from public.ootd_social_publications p where p.queue_id=q.id);
