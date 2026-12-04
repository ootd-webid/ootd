begin;
do $$begin
 if ootd_private.content_priority('hijab','2027-02-15')<>10 or ootd_private.content_priority('sepatu','2027-02-15')<>0 or ootd_private.content_priority('hijab','2027-03-12')<>0 then raise exception 'seasonal priority mismatch';end if;
 if ootd_private.content_context('2027-02-15')->'occasion'->>'event_date'<>'2027-03-10' then raise exception 'calendar date mismatch';end if;
 if has_function_privilege('anon','public.ootd_trend_claim(uuid)','execute') or has_function_privilege('authenticated','public.ootd_content_context(date)','execute') or has_table_privilege('authenticated','public.ootd_content_trends','select') then raise exception 'research data exposed';end if;
 if (ootd_private.fashion_tags('Salima Dress Set Rok Tunik dengan Kerudung Pasmina','busana-muslim'))[3]<>'#BusanaMuslim' then raise exception 'wrong named product tag';end if;
 insert into public.ootd_content_trends(day,ticket) values((now() at time zone 'Asia/Jakarta')::date,'65000000-0000-4000-8000-000000000001');
end $$;
set local role service_role;
do $$begin
 if public.ootd_trend_claim('65000000-0000-4000-8000-000000000001') is null then raise exception 'worker claim rejected';end if;
 if public.ootd_trend_claim('65000000-0000-4000-8000-000000000001') is not null then raise exception 'replay accepted';end if;
 if public.ootd_trend_finish('65000000-0000-4000-8000-000000000001','hijab','https://fimela.com.evil.invalid/x',(now() at time zone 'Asia/Jakarta')::date) then raise exception 'foreign domain accepted';end if;
 if not public.ootd_trend_finish('65000000-0000-4000-8000-000000000001','hijab','https://www.fimela.com/fashion/read/fixture',(now() at time zone 'Asia/Jakarta')::date) then raise exception 'valid topic rejected';end if;
 if public.ootd_trend_finish('65000000-0000-4000-8000-000000000001',null,null,null) then raise exception 'finish replay accepted';end if;
 if public.ootd_content_context((now() at time zone 'Asia/Jakarta')::date)->'trend'->>'category'<>'hijab' then raise exception 'trend not visible';end if;
end $$;
reset role;
rollback;
