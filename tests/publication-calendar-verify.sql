-- Isolated fixture only. Verify real scheduler behavior without any Meta requests.
do $$ declare c public.ootd_social_settings%rowtype; n integer; legacy_slot timestamp;begin
 select * into c from public.ootd_social_settings where id=true;
 -- The prior fixture's configured slot is authoritative, not the current wall clock.
 legacy_slot:=date '2030-01-07'+(c.days[1]-1)+c.times[1]::time;
 select count(*) into n from ootd_private.social_calendar_slots(c,legacy_slot);
 if n<>2 then raise exception 'Legacy schedule changed: %',n;end if;
 update public.ootd_social_settings set calendar='{"cooldown":7,"weekly":{"1":[],"2":[],"3":[{"time":"08:00","channel":"both","kind":"photo","photo_count":1,"product_id":null}],"4":[],"5":[],"6":[],"7":[]},"dates":{"2030-01-02":[],"2030-01-03":[{"time":"12:00","channel":"facebook","kind":"text","photo_count":0,"product_id":null},{"time":"19:00","channel":"instagram","kind":"reels","photo_count":0,"product_id":null}]}}' where id=true;
 select * into c from public.ootd_social_settings where id=true;
 if exists(select 1 from ootd_private.social_calendar_slots(c,'2030-01-02 08:00')) then raise exception 'Empty override failed';end if;
 if (select count(*) from ootd_private.social_calendar_slots(c,'2030-01-09 08:00'))<>2 then raise exception 'Cross-platform expansion failed';end if;
 perform ootd_private.social_schedule_minute('2030-01-03 12:00');
 perform ootd_private.social_schedule_minute('2030-01-03 12:00');
 if (select count(*) from public.ootd_social_queue where platform='facebook_text' and slot='2030-01-03 05:00:00+00' and content_kind='text' and affiliate_url='https://s.shopee.co.id/legacy?x=1')<>1 then raise exception 'Text draft idempotency or affiliate URL failed';end if;
 perform ootd_private.social_schedule_minute('2030-01-03 19:00');
 if not exists(select 1 from public.ootd_social_queue where platform='instagram_reels' and slot='2030-01-03 12:00:00+00' and cardinality(media_paths)=1) then raise exception 'Reels selection failed';end if;
 if has_function_privilege('authenticated','ootd_private.social_schedule_minute(timestamp)','execute') then raise exception 'Scheduler exposed';end if;
end $$;
select 'PASS calendar date override, recurring schedule, per-slot kinds, timezone and idempotency' as result;
