begin;
do $test$
declare target uuid; replacement uuid; prod public.products%rowtype; chosen_slot timestamptz:=date_trunc('minute',now()+interval '40 days'); day text; tm text; result text; saved_caption text;
begin
 if has_function_privilege('authenticated','public.ootd_social_lifecycle(uuid,bigint,text,timestamptz)','EXECUTE') or has_function_privilege('anon','public.ootd_social_lifecycle(uuid,bigint,text,timestamptz)','EXECUTE') then raise exception 'RPC exposed';end if;
 select * into prod from public.products where status='active' and deleted_at is null and affiliate_url<>'' limit 1;
 if not found then raise exception 'Active fixture product required';end if;
 insert into public.ootd_social_queue(platform,slot,product_id,product_name,caption,affiliate_url,content_kind,media_paths) values('facebook_text',now()-interval '100 days',prod.id,prod.name,'Caption lifecycle #afiliasi',prod.affiliate_url,'text','{}') returning id into target;
 select caption into saved_caption from public.ootd_social_queue where id=target;
 if public.ootd_social_lifecycle(target,99,'archive')<>'conflict' then raise exception 'Stale revision accepted';end if;
 if public.ootd_social_lifecycle(target,0,'reschedule',now()-interval '1 day')<>'slot_invalid' then raise exception 'Past slot accepted';end if;
 if public.ootd_social_lifecycle(target,0,'archive')<>'ok' then raise exception 'Archive failed';end if;
 if not exists(select from public.ootd_social_queue where id=target and archived_at is not null and caption=saved_caption) then raise exception 'Archive lost content';end if;
 day:=to_char(chosen_slot at time zone 'Asia/Jakarta','YYYY-MM-DD');tm:=to_char(chosen_slot at time zone 'Asia/Jakarta','HH24:MI');
 update public.ootd_social_settings set calendar=jsonb_set(calendar,array['dates',day],jsonb_build_array(jsonb_build_object('time',tm,'channel','facebook','kind','text','photo_count',0,'product_id',prod.id))) where id=true;
 if public.ootd_social_lifecycle(target,1,'reschedule',chosen_slot)<>'ok' then raise exception 'Reschedule failed';end if;
 select id into replacement from public.ootd_social_queue where platform='facebook_text' and ootd_social_queue.slot=chosen_slot;
 if replacement is null then raise exception 'Replacement missing';end if;
 if not exists(select from public.ootd_social_queue where id=target and state='deleted' and media_paths='{}' and affiliate_url='') then raise exception 'Tombstone missing';end if;
 if not exists(select from public.ootd_social_queue where id=replacement and caption=saved_caption and affiliate_url=prod.affiliate_url and archived_at is null and edited_at is not null) then raise exception 'Replacement lost content';end if;
 if public.ootd_social_lifecycle(replacement,0,'archive')<>'not_overdue' then raise exception 'Future archive accepted';end if;
end $test$;
rollback;
