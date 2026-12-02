do $$ declare q public.ootd_social_queue%rowtype; tags text[]; suffix text;begin
 if ootd_private.fashion_tags('Pashmina Kaos Rayon','hijab')<>array['#OOTD','#FashionIndonesia','#Pashmina','#Hijab'] then raise exception 'Pashmina mapping';end if;
 if ootd_private.fashion_tags('Jilbab Noura Instan Bergo','hijab')<>array['#OOTD','#FashionIndonesia','#Bergo','#Hijab'] then raise exception 'Bergo mapping';end if;
 if ootd_private.fashion_tags('Gamis Zeyna','busana-muslim')<>array['#OOTD','#FashionIndonesia','#Gamis','#BusanaMuslim'] then raise exception 'Gamis mapping';end if;
 if ootd_private.fashion_tags('Mahreen Abaya','busana-muslim')<>array['#OOTD','#FashionIndonesia','#Abaya','#BusanaMuslim'] then raise exception 'Abaya mapping';end if;
 select * into q from public.ootd_social_queue where product_id='20000000-0000-4000-8000-000000000001' and state='draft' limit 1;
 if not found then raise exception 'Draft fixture missing';end if;
 tags:=public.ootd_fashion_tags(q.product_id);suffix:=array_to_string(tags,' ')||' #afiliasi';
 if right(q.caption,length(suffix))<>suffix then raise exception 'Existing draft normalization failed';end if;
 update public.ootd_social_queue set caption='Caption natural #OOTD #ootd #FYP #afiliasi' where id=q.id;
 if not exists(select 1 from public.ootd_social_queue where id=q.id and caption='Caption natural'||E'\n\n'||suffix and affiliate_url=q.affiliate_url and media_paths=q.media_paths and state=q.state) then raise exception 'Manual caption normalization failed';end if;
 if has_function_privilege('anon','public.ootd_fashion_tags(uuid)','EXECUTE') or has_function_privilege('authenticated','public.ootd_fashion_tags(uuid)','EXECUTE') then raise exception 'Hashtag RPC exposed';end if;
end $$;
select 'PASS fixed niche, product mapping, deduplication, preserved metadata' as result;
