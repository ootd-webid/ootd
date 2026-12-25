begin;
do $$
declare q uuid; t uuid:=gen_random_uuid(); next_ticket uuid:=gen_random_uuid(); p public.products%rowtype; v text:=repeat('a',64);
begin
 select * into p from public.products where status='active' and deleted_at is null limit 1;
 if not found then raise exception 'missing product fixture';end if;
 update public.ootd_threads_connection set state='valid',expires_at=now()+interval '1 day',enabled=true where id;
 insert into public.ootd_threads_queue(slot,product_id,product_name,affiliate_url,caption,topic,content_kind,media_paths,state,source,ticket,dispatched_at)
 values(now(),p.id,p.name,p.affiliate_url,'Fixture #afiliasi','Fashion','reels',array['fixture.mp4'],'queued','manual',t,now()) returning id into q;
 if public.ootd_threads_claim(t) is null then raise exception 'claim failed';end if;
 if public.ootd_threads_save_video_container(t,'42','invalid') then raise exception 'invalid fingerprint accepted';end if;
 if not public.ootd_threads_save_video_container(t,'42',v) then raise exception 'checkpoint not saved';end if;
 if public.ootd_threads_save_video_container(t,'43',v) then raise exception 'checkpoint overwritten';end if;
 if public.ootd_threads_defer_video_container(t,'43') then raise exception 'wrong container accepted';end if;
 if not public.ootd_threads_defer_video_container(t,'42') then raise exception 'defer failed';end if;
 if public.ootd_threads_claim(t) is not null then raise exception 'old ticket reused';end if;
 update public.ootd_threads_queue set ticket=next_ticket,dispatched_at=now() where id=q;
 if (public.ootd_threads_claim(next_ticket)->>'video_container_id') is distinct from '42' then raise exception 'checkpoint lost on next claim';end if;
 if not public.ootd_threads_begin(next_ticket,(select revision from public.ootd_threads_connection where id)) then raise exception 'send gate failed';end if;
 if public.ootd_threads_defer_video_container(next_ticket,'42') then raise exception 'sending replayed';end if;
 update public.ootd_threads_queue set state='uncertain' where id=q;
 if public.ootd_threads_defer_video_container(next_ticket,'42') then raise exception 'uncertain replayed';end if;
 update public.ootd_threads_queue set state='published',remote_id='99' where id=q;
 if public.ootd_threads_defer_video_container(next_ticket,'42') then raise exception 'published replayed';end if;
 if has_function_privilege('anon','public.ootd_threads_save_video_container(uuid,text,text)','execute') or has_function_privilege('authenticated','public.ootd_threads_defer_video_container(uuid,text)','execute') then raise exception 'checkpoint exposed';end if;
end $$;
rollback;
