begin;
do $$
declare b text[]; caption_tags text[]; q public.ootd_social_queue%rowtype; p public.products%rowtype;
begin
 b:=ootd_private.comment_tag_bank('Jilbab Noura Instan Bergo','hijab');
 caption_tags:=ootd_private.fashion_tags('Jilbab Noura Instan Bergo','hijab');
 if cardinality(b)<12 or cardinality(b)>20 or b[1:3]<>array['#OOTDIndonesia','#InspirasiOOTD','#HijabStyle'] or b && caption_tags then raise exception 'Invalid comment bank';end if;
 if not '#KokoStyle'=any(ootd_private.comment_tag_bank('Baju koko','busana-muslim')) or '#HijabStyle'=any(ootd_private.comment_tag_bank('Baju koko','busana-muslim')) then raise exception 'Wrong niche';end if;
 select * into p from public.products where status='active' and deleted_at is null limit 1;
 insert into public.ootd_social_queue(platform,slot,product_id,product_name,caption,affiliate_url,content_kind,media_paths)
 values('instagram_feed','2099-01-03T00:00:00Z',p.id,p.name,'Caption #FYP',p.affiliate_url,'photo','{}') returning * into q;
 if cardinality(q.comment_hashtags)<>3 or q.caption not like '%#afiliasi' or q.caption not ilike '%link di bio%' or (select count(*) from regexp_matches(q.caption,'#[[:alnum:]_]+','g'))<>2 or exists(select 1 from unnest(q.comment_hashtags) t where position(lower(t) in lower(q.caption))>0) then raise exception 'Invalid separation';end if;
 if has_function_privilege('anon','public.ootd_comment_tags(uuid)','execute') or has_function_privilege('authenticated','public.ootd_comment_tags(uuid)','execute') then raise exception 'RPC exposed';end if;
end $$;
rollback;
