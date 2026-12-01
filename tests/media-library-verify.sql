do $$ declare p uuid;v text;begin
 select id,video_path into p,v from public.products where id='20000000-0000-4000-8000-000000000001';
 if (select video_paths from public.products where id=p) is distinct from array[v] then raise exception 'Legacy video mismatch';end if;
 if public.ootd_valid_video_paths(p,array[v,v]) or public.ootd_valid_video_paths(p,array['other/asset.mp4']) then raise exception 'Invalid video accepted';end if;
 update public.products set video_paths=array[v,p::text||'/30000000-0000-4000-8000-000000000010.webm',p::text||'/30000000-0000-4000-8000-000000000011.mp4'] where id=p;
 if (select cardinality(video_paths) from public.products where id=p)<>3 then raise exception 'Three videos failed';end if;
 begin update public.products set video_paths=video_paths||array[p::text||'/30000000-0000-4000-8000-000000000012.mp4'] where id=p;raise exception 'Fourth video accepted';exception when check_violation then null;end;
 if has_function_privilege('authenticated','public.ootd_ai_take_global()','EXECUTE') or has_table_privilege('authenticated','public.ootd_visual_cache','SELECT') then raise exception 'Internal cache/budget exposed';end if;
 if not public.ootd_ai_take_global() or not public.ootd_ai_take_global() or public.ootd_ai_take_global() then raise exception 'Global RPM failed';end if;
 if not public.ootd_visual_claim(repeat('a',64),gen_random_uuid()) or public.ootd_visual_claim(repeat('a',64),gen_random_uuid()) then raise exception 'Duplicate claim accepted';end if;
 if (select affiliate_url from public.products where id=p)<>'https://s.shopee.co.id/legacy?x=1' then raise exception 'Affiliate URL changed';end if;
end $$;
select 'PASS expanded media and shared quota' as result;
