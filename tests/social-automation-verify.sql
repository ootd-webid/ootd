-- Use one transaction clock so a wall-clock minute rollover cannot invalidate the schedule.
begin;
-- Run only in isolated test fixture.
do $$ begin
 if (select enabled from public.ootd_social_settings) then raise exception 'Draft scheduler enabled by default';end if;
 perform ootd_private.social_schedule_drafts();
 if exists(select 1 from public.ootd_social_queue) then raise exception 'Disabled scheduler created drafts';end if;
end $$;
set role authenticated;
do $$ begin
 if has_table_privilege('authenticated','public.ootd_social_connection','SELECT') or has_function_privilege('authenticated','public.ootd_social_read_secret()','EXECUTE') or has_function_privilege('authenticated','public.ootd_social_store_secret(text,jsonb)','EXECUTE') then raise exception 'Credential access exposed';end if;
end $$;
reset role;
set role service_role;
select public.ootd_social_store_secret('{"token":"synthetic","appSecret":"fixture"}','{"page_name":"Fixture","instagram_username":"fixture"}'::jsonb);
do $$ begin if public.ootd_social_read_secret()->>'value' is distinct from '{"token":"synthetic","appSecret":"fixture"}' then raise exception 'Secret roundtrip failed';end if;end $$;
select public.ootd_social_store_secret('{"token":"replacement"}','{"page_name":"Updated","instagram_username":"fixture"}'::jsonb);
do $$ begin if public.ootd_social_read_secret()->>'value' is distinct from '{"token":"replacement"}' then raise exception 'Replacement failed';end if;end $$;
select public.ootd_social_store_secret(null,null);
do $$ begin if public.ootd_social_read_secret() is not null then raise exception 'Disconnect did not remove credential';end if;end $$;
reset role;
update public.ootd_social_settings set enabled=true,platforms=array['facebook_feed','instagram_reels'],days=array[extract(isodow from now() at time zone 'Asia/Jakarta')::integer],times=array[to_char(now() at time zone 'Asia/Jakarta','HH24:MI')];
insert into public.ootd_caption_history(product_id,platform,caption) values('20000000-0000-4000-8000-000000000001','facebook','Caption #afiliasi');
select ootd_private.social_schedule_drafts();
select ootd_private.social_schedule_drafts();
do $$ begin
 if (select count(*) from public.ootd_social_queue)<>1 then raise exception 'Duplicate or ineligible media draft';end if;
 if not exists(select 1 from public.ootd_social_queue where affiliate_url='https://s.shopee.co.id/legacy?x=1' and state='draft' and platform='facebook_feed' and caption='Caption #afiliasi') then raise exception 'Draft content changed';end if;
end $$;
select 'PASS social draft scheduler and credential authorization' as result;

commit;
