begin;
do $$
declare p text:='/storage/v1/object/sign/ootd-social-media/11111111-1111-1111-1111-111111111111/22222222-2222-2222-2222-222222222222.jpg'; q uuid:=gen_random_uuid();
begin
 insert into public.ootd_social_publications(queue_id,platform,slot,draft_revision,instagram_container_asset,instagram_container_children)
 values(q,'instagram_feed','2099-01-02T00:00:00Z',0,p||','||p,array['100','101']);
 update public.ootd_social_publications set instagram_container_id='102' where queue_id=q;
 if not exists(select 1 from public.ootd_social_publications where queue_id=q and instagram_container_id='102' and cardinality(instagram_container_children)=2) then raise exception 'checkpoint lost';end if;
 begin
  update public.ootd_social_publications set instagram_container_children=array['100',null] where queue_id=q;
  raise exception 'invalid child accepted';
 exception when check_violation then null;end;
 if has_table_privilege('anon','public.ootd_social_publications','select') or has_table_privilege('authenticated','public.ootd_social_publications','update') then raise exception 'checkpoint exposed';end if;
 if to_regclass('public.ootd_market_sync_log_product_idx') is null then raise exception 'missing log index';end if;
end $$;
rollback;
