do $$
declare tags text[]; bank text[]; caption text; n integer; p text;
begin
 tags:=ootd_private.fashion_tags('Gamis wanita DINA model dress','busana-muslim');
 if cardinality(tags)<>4 or tags[1]<>'#OutfitOfTheDeen' or tags[3]<>'#Gamis' or tags[4] not ilike '%Dina%' then raise exception 'specific product identity failed: %',tags;end if;
 bank:=ootd_private.comment_tag_bank('Gamis wanita DINA model dress','busana-muslim');
 if bank[1]<>tags[4] or not '#OutfitOfTheDeen'=any(bank) or not '#GamisDina'=any(bank) or tags[3]=any(bank) then raise exception 'specific comment bank failed: %',bank;end if;
 tags:=ootd_private.fashion_tags('Pashmina Kaos Rayon','hijab');
 if tags[3]<>'#Pashmina' or tags[4] not ilike '%Rayon%' then raise exception 'material/name tag missing: %',tags;end if;
 foreach p in array array['Gamis','Gamis dijamin viral gratis ongkir diskon 80','Pashmina Kaos Rayon','!!!'] loop
  tags:=ootd_private.fashion_tags(p,'busana-muslim');
  select count(distinct lower(t)) into n from unnest(tags) t;
  if n<>4 or exists(select 1 from unnest(tags) t where t !~ '^#[[:alnum:]_]{2,50}$') then raise exception 'invalid caption tags: %',tags;end if;
  caption:=ootd_private.casual_product_caption(p,timestamp '2026-12-09 09:00:00');
  if caption is null or length(caption)>300 or caption ilike '%dijamin viral%' or caption ilike '%gratis ongkir%' or caption ilike '%diskon 80%' then raise exception 'unsafe fallback: %',caption;end if;
 end loop;
 if has_function_privilege('anon','ootd_private.product_identity_tag(text,text,text)','EXECUTE') or has_function_privilege('authenticated','ootd_private.casual_product_caption(text,timestamp without time zone)','EXECUTE') then raise exception 'internal function exposed';end if;
end $$;
select 'PASS specific name and type, safe comment bank, natural fallback, permissions' as result;
