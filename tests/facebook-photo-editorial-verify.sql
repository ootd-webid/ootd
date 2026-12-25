begin;
do $$
declare t uuid:=gen_random_uuid(); s timestamptz:=((now() at time zone 'Asia/Jakarta')::date+2+time '17:30') at time zone 'Asia/Jakarta'; v text:='Perpaduan warna netral dan tekstur yang sederhana membantu menyusun gaya sehari-hari yang serasi.'; qid uuid; claim jsonb;
begin
 update public.ootd_facebook_editorial_settings set enabled=true,times=array['12:00','16:30','17:30'],enabled_since=now() where id;
 update public.ootd_social_settings set enabled=true,calendar=jsonb_build_object('weekly',jsonb_build_object('1','[]'::jsonb,'2','[]'::jsonb,'3','[]'::jsonb,'4','[]'::jsonb,'5','[]'::jsonb,'6','[]'::jsonb,'7','[]'::jsonb),'dates','{}'::jsonb,'cooldown',1) where id;
 update public.ootd_instagram_editorial_settings set enabled=false where id;
 insert into public.ootd_facebook_editorial_jobs(slot,style,ticket,dispatched_at,attempts) values(s,'inspiration',t,now(),1);
 if public.ootd_facebook_editorial_claim(t) is null then raise exception 'claim failed';end if;
 if not public.ootd_facebook_editorial_finish(t,v,'template',null) then raise exception 'photo editorial generation rejected';end if;
 select queue_id into qid from public.ootd_facebook_editorial_jobs where slot=s;
 if not exists(select 1 from public.ootd_social_queue where id=qid and editorial and platform='facebook_feed' and content_kind='photo' and media_paths=array[qid::text||'.jpg'] and affiliate_url='') then raise exception 'photo editorial payload wrong';end if;
 claim:=public.ootd_instagram_editorial_render_claim();
 if claim is null or claim->>'id'<>qid::text then raise exception 'shared renderer did not claim photo';end if;
 if not public.ootd_instagram_editorial_render_allowed(qid,(claim->>'lease')::uuid) or public.ootd_instagram_editorial_render_allowed(qid,gen_random_uuid()) then raise exception 'render lease authorization wrong';end if;
 if public.ootd_facebook_editorial_finish(t,v,'template',null) then raise exception 'replayed generation ticket';end if;
 if has_function_privilege('anon','public.ootd_instagram_editorial_render_claim()','EXECUTE') or has_function_privilege('authenticated','public.ootd_instagram_editorial_render_allowed(uuid,uuid)','EXECUTE') then raise exception 'renderer exposed';end if;
end $$;
rollback;
