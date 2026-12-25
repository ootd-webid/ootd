begin;
do $test$
declare p public.products%rowtype; q uuid:=gen_random_uuid(); q2 uuid:=gen_random_uuid(); q3 uuid:=gen_random_uuid(); q4 uuid:=gen_random_uuid();
 t uuid:=gen_random_uuid(); t2 uuid:=gen_random_uuid(); t3 uuid:=gen_random_uuid(); t4 uuid:=gen_random_uuid(); retry_ticket uuid:=gen_random_uuid();
 due timestamptz:=now()+interval '5 hours'; rev bigint; claimed jsonb; before_caption text; saved_caption text:='Rok dan atasan polos bisa jadi ide padu padan yang sederhana. Coba lihat detail modelnya. #afiliasi';
begin
 select * into p from public.products where status='active' and deleted_at is null and affiliate_url<>'' limit 1;
 if not found then raise exception 'Missing catalog fixture';end if;
 perform ootd_private.plan_content('facebook_reels',due,true);
 insert into public.ootd_social_queue(id,platform,slot,product_id,product_name,caption,affiliate_url,content_kind,media_paths)
 values(q,'facebook_reels',due,p.id,p.name,'Fallback #afiliasi',p.affiliate_url,'reels',array['fixture.mp4']) returning revision,caption into rev,before_caption;
 insert into public.ootd_scheduled_caption_jobs(queue_id,draft_revision,state,attempts,ticket,dispatched_at) values(q,rev,'generating',1,t,now());
 if public.ootd_scheduled_caption_claim(gen_random_uuid()) is not null then raise exception 'Forged ticket';end if;
 claimed:=public.ootd_scheduled_caption_claim(t);
 if claimed->'content_plan' is null or claimed->>'product_id' is distinct from p.id::text or public.ootd_scheduled_caption_claim(t) is not null then raise exception 'Claim missing or replayed';end if;
 if not public.ootd_scheduled_caption_finish(t,saved_caption,'openai',null) or public.ootd_scheduled_caption_finish(t,saved_caption,'openai',null) then raise exception 'Finish missing or replayed';end if;
 if not exists(select 1 from public.ootd_social_queue where id=q and revision=rev+1 and caption<>before_caption and product_id=p.id and affiliate_url=p.affiliate_url and slot=due and media_paths=array['fixture.mp4']) then raise exception 'Caption-only revision guard failed';end if;
 if exists(select 1 from public.ootd_social_publications where queue_id=q) then raise exception 'Caption worker published';end if;

 perform ootd_private.plan_content('instagram_reels',due,true);
 insert into public.ootd_social_queue(id,platform,slot,product_id,product_name,caption,affiliate_url,content_kind,media_paths)
 values(q2,'instagram_reels',due,p.id,p.name,'Fallback #afiliasi',p.affiliate_url,'reels',array['fixture2.mp4']) returning revision into rev;
 insert into public.ootd_scheduled_caption_jobs(queue_id,draft_revision,state,attempts,ticket,dispatched_at) values(q2,rev,'generating',1,t2,now());
 if public.ootd_scheduled_caption_claim(t2) is null then raise exception 'Second claim failed';end if;
 update public.ootd_social_queue set caption='Owner edit #afiliasi' where id=q2;
 if public.ootd_scheduled_caption_finish(t2,saved_caption,'openai',null) then raise exception 'Owner edit overwritten';end if;
 if not exists(select 1 from public.ootd_social_queue where id=q2 and caption like 'Owner edit%') then raise exception 'Owner caption lost';end if;

 perform ootd_private.plan_content('facebook_reels',due+interval '1 minute',true);
 insert into public.ootd_social_queue(id,platform,slot,product_id,product_name,caption,affiliate_url,content_kind,media_paths)
 values(q3,'facebook_reels',due+interval '1 minute',p.id,p.name,'Fallback #afiliasi',p.affiliate_url,'reels',array['fixture3.mp4']) returning revision,caption into rev,before_caption;
 insert into public.ootd_scheduled_caption_jobs(queue_id,draft_revision,state,attempts,ticket,dispatched_at) values(q3,rev,'generating',1,t3,now());
 if public.ootd_scheduled_caption_claim(t3) is null then raise exception 'Third claim failed';end if;
 if public.ootd_scheduled_caption_finish(t3,'A forbidden link https://example.invalid #afiliasi','openai',null) then raise exception 'Invalid caption accepted';end if;
 if (select state from public.ootd_scheduled_caption_jobs where queue_id=q3)<>'queued' then raise exception 'Retry not queued';end if;
 update public.ootd_scheduled_caption_jobs set state='generating',attempts=2,ticket=retry_ticket,dispatched_at=now() where queue_id=q3;
 if public.ootd_scheduled_caption_claim(retry_ticket) is null then raise exception 'Retry claim failed';end if;
 if public.ootd_scheduled_caption_finish(retry_ticket,null,null,'provider_quota') then raise exception 'Missing caption accepted';end if;
 if (select state from public.ootd_scheduled_caption_jobs where queue_id=q3)<>'fallback' or (select caption from public.ootd_social_queue where id=q3)<>before_caption then raise exception 'Fallback lost';end if;

 perform ootd_private.plan_content('instagram_reels',due+interval '2 minutes',true);
 insert into public.ootd_social_queue(id,platform,slot,product_id,product_name,caption,affiliate_url,content_kind,media_paths)
 values(q4,'instagram_reels',due+interval '2 minutes',p.id,p.name,'Fallback #afiliasi',p.affiliate_url,'reels',array['fixture4.mp4']) returning revision into rev;
 insert into public.ootd_scheduled_caption_jobs(queue_id,draft_revision,state,attempts,ticket,dispatched_at) values(q4,rev,'generating',1,t4,now());
 insert into public.ootd_story_jobs(queue_id,draft_revision,slot) values(q4,rev,due+interval '2 minutes');
 if public.ootd_scheduled_caption_claim(t4) is not null then raise exception 'Prepared Story allowed unsafe caption edit';end if;
 if (select state from public.ootd_scheduled_caption_jobs where queue_id=q4)<>'cancelled' then raise exception 'Story lock not recorded';end if;
 if has_table_privilege('authenticated','public.ootd_scheduled_caption_jobs','select') or has_function_privilege('anon','public.ootd_scheduled_caption_claim(uuid)','execute') or has_function_privilege('authenticated','public.ootd_scheduled_caption_finish(uuid,text,text,text)','execute') then raise exception 'Internal worker exposed';end if;
end $test$;
rollback;
