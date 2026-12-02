-- Canonical fashion hashtags, shared by scheduled drafts and caption Edge Function.
create function ootd_private.fashion_tags(product_name text,category_slug text) returns text[] language plpgsql immutable set search_path='' as $$
declare name text:=lower(coalesce(product_name,'')); cat text:=lower(coalesce(category_slug,'')); primary_tag text; secondary_tag text;
begin
 if name ~ '\m(pashmina)\M' then primary_tag:='#Pashmina';secondary_tag:='#Hijab';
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
revoke all on function ootd_private.fashion_tags(text,text) from public,anon,authenticated,service_role;
create function public.ootd_fashion_tags(target uuid) returns text[] language sql stable security definer set search_path='' as $$
 select ootd_private.fashion_tags(p.name,c.slug) from public.products p left join public.categories c on c.id=p.category_id where p.id=target
$$;
revoke all on function public.ootd_fashion_tags(uuid) from public,anon,authenticated;
grant execute on function public.ootd_fashion_tags(uuid) to service_role;
-- Keep the original caption body and exact separate affiliate URL. Replace inconsistent tags, not the text.
create function ootd_private.normalize_social_hashtags() returns trigger language plpgsql security definer set search_path='' as $$
declare tags text[]; body text;
begin
 if new.state='deleted' or new.product_id is null then return new;end if;
 tags:=public.ootd_fashion_tags(new.product_id);
 if tags is null then return new;end if;
 body:=btrim(regexp_replace(coalesce(new.caption,''),'#[[:alnum:]_]+','','g'), E' \t\r\n');
 body:=regexp_replace(body,'[ \t]+(\r?\n|$)','\1','g');
 if body='' then body:=new.product_name;end if;
 new.caption:=body||E'\n\n'||array_to_string(tags,' ')||' #afiliasi';
 return new;
end $$;
revoke all on function ootd_private.normalize_social_hashtags() from public,anon,authenticated,service_role;
create trigger ootd_social_hashtag_policy before insert or update of caption,product_id on public.ootd_social_queue for each row execute function ootd_private.normalize_social_hashtags();
-- Normalize all still-unpublished drafts; preserve body, slot, media, state and original link.
update public.ootd_social_queue set caption=caption where state in ('draft','skipped') and product_id is not null;
