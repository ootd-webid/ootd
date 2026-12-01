-- Isolated fixture only. Verify edits and tombstones without Meta calls.
do $$ declare q public.ootd_social_queue%rowtype; result text; begin
 select * into q from public.ootd_social_queue where state='skipped' and slot>now() and platform='facebook_reels' order by slot limit 1;
 if not found then raise exception 'Missing fixture';end if;
 if public.ootd_social_mutate_draft(q.id,q.revision,'edit','Caption uji',q.media_paths)<>'ok' then raise exception 'Edit failed';end if;
 if public.ootd_social_mutate_draft(q.id,q.revision,'delete')<>'conflict' then raise exception 'Stale revision accepted';end if;
 if public.ootd_social_mutate_draft(q.id,q.revision+1,'edit','Caption uji',array['another-product/video.mp4'])<>'media_invalid' then raise exception 'Cross-product media accepted';end if;
 if public.ootd_social_mutate_draft(q.id,q.revision+1,'edit','Caption https://example.invalid',q.media_paths)<>'caption_invalid' then raise exception 'Unexpected link accepted';end if;
 if public.ootd_social_mutate_draft(q.id,q.revision+1,'restore')<>'ok' then raise exception 'Restore failed';end if;
 update public.ootd_social_settings set caption_mode=case when caption_mode='stored' then 'catalog' else 'stored' end where id=true;
 if not exists(select 1 from public.ootd_social_queue where id=q.id and caption like 'Caption uji%' and affiliate_url=q.affiliate_url and state='draft') then raise exception 'Manual edit lost';end if;
 if public.ootd_social_mutate_draft(q.id,q.revision+2,'delete')<>'ok' then raise exception 'Delete failed';end if;
 perform ootd_private.social_prepare_window(date_trunc('minute',now() at time zone 'Asia/Jakarta'));
 if not exists(select 1 from public.ootd_social_queue where id=q.id and state='deleted' and cardinality(media_paths)=0 and affiliate_url='') then raise exception 'Tombstone missing';end if;
 if has_function_privilege('authenticated','public.ootd_social_mutate_draft(uuid,bigint,text,text,text[])','EXECUTE') or has_function_privilege('anon','public.ootd_social_mutate_draft(uuid,bigint,text,text,text[])','EXECUTE') then raise exception 'RPC exposed';end if;
end $$;
select 'PASS draft mutation, preservation, ownership and idempotent deletion' as result;
