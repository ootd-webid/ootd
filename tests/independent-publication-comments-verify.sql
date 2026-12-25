-- Isolated CI only. No HTTP calls; synthetic receipts roll back.
begin;
do $$
declare p public.products%rowtype;q uuid;t uuid:=gen_random_uuid();old uuid;old_ticket uuid:=gen_random_uuid();due timestamptz:=date_trunc('minute',now())-interval '2 days';
begin
 if has_function_privilege('anon','public.ootd_social_publish_link_comment(uuid,text,text)','EXECUTE') or has_function_privilege('authenticated','public.ootd_social_publish_link_comment(uuid,text,text)','EXECUTE') then raise exception 'link comment RPC exposed';end if;
 select * into p from public.products where status='active' and deleted_at is null and affiliate_url like 'https://%' limit 1;
 if not found then raise exception 'fixture product missing';end if;
 insert into public.ootd_social_queue(platform,slot,product_id,product_name,caption,affiliate_url,content_kind,media_paths) values('facebook_reels',due,p.id,p.name,'Caption #afiliasi',p.affiliate_url,'reels',array[p.id::text||'/video.mp4']) returning id into q;
 insert into public.ootd_social_publications(queue_id,platform,slot,draft_revision,state,ticket,remote_id,published_at) select id,platform,slot,revision,'published',t,'123',now() from public.ootd_social_queue where id=q;
 if public.ootd_social_publish_link_comment(gen_random_uuid(),'pending') then raise exception 'forged link ticket';end if;
 if public.ootd_social_publish_link_comment(t,'published','99') then raise exception 'unclaimed link receipt accepted';end if;
 if not public.ootd_social_publish_link_comment(t,'pending') or public.ootd_social_publish_link_comment(t,'pending') then raise exception 'link claim not exclusive';end if;
 if public.ootd_social_publish_link_comment(t,'published','invalid') then raise exception 'invalid remote id accepted';end if;
 if not public.ootd_social_publish_link_comment(t,'published','99') or public.ootd_social_publish_link_comment(t,'pending') then raise exception 'link receipt/replay wrong';end if;
 if not public.ootd_social_publish_comment(t,'pending') or not public.ootd_social_publish_comment(t,'published','100') then raise exception 'independent hashtag failed';end if;
 if not exists(select 1 from public.ootd_social_publications where queue_id=q and link_comment_state='published' and link_comment_id='99' and comment_state='published' and comment_id='100') then raise exception 'independent receipts missing';end if;
 insert into public.ootd_social_queue(platform,slot,product_id,product_name,caption,affiliate_url,content_kind,media_paths) values('facebook_reels',due-interval '1 minute',p.id,p.name,'Caption #afiliasi',p.affiliate_url,'reels',array[p.id::text||'/video.mp4']) returning id into old;
 insert into public.ootd_social_publications(queue_id,platform,slot,draft_revision,state,ticket,remote_id,published_at,comment_state,comment_id) select id,platform,slot,revision,'published',old_ticket,'124',now(),'published','98' from public.ootd_social_queue where id=old;
 if public.ootd_social_publish_link_comment(old_ticket,'pending') then raise exception 'legacy comment replay accepted';end if;
end $$;
rollback;
