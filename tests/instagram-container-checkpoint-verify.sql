do $$ begin
 if has_table_privilege('anon','public.ootd_social_publications','select') or has_table_privilege('authenticated','public.ootd_social_publications','update') then raise exception 'checkpoint must remain private'; end if;
end $$;
begin;
insert into public.ootd_social_publications(queue_id,platform,slot,draft_revision,instagram_container_id,instagram_container_asset)
 values(gen_random_uuid(),'instagram_reels','2099-01-01T00:00:00Z',0,'123','/storage/v1/object/sign/ootd-social-media/11111111-1111-1111-1111-111111111111/22222222-2222-2222-2222-222222222222.mp4');
do $$ begin
 begin
  insert into public.ootd_social_publications(queue_id,platform,slot,draft_revision,instagram_container_id,instagram_container_asset)
  values(gen_random_uuid(),'facebook_reels','2099-01-01T00:00:00Z',0,'123','/storage/v1/object/sign/ootd-social-media/11111111-1111-1111-1111-111111111111/22222222-2222-2222-2222-222222222222.mp4');
  raise exception 'non Instagram checkpoint accepted';
 exception when check_violation then null; end;
end $$;
rollback;
