begin;
do $$begin
 if exists(select 1 from public.products where reviews is distinct from '[]'::jsonb) then raise exception 'public reviews not cleared';end if;
 if exists(select 1 from public.ootd_market_settings where 'reviews'=any(fields)) then raise exception 'review sync still enabled';end if;
 if has_table_privilege('anon','ootd_private.retired_product_reviews','select') or has_table_privilege('authenticated','ootd_private.retired_product_reviews','select') then raise exception 'retired data exposed';end if;
 begin update public.ootd_market_settings set fields=array['reviews'];raise exception 'retired field allowed';exception when check_violation then null;end;
 if position('finish_market_legacy' in pg_get_functiondef('public.ootd_finish_market_daily(uuid,timestamptz,text,boolean,jsonb)'::regprocedure))>0 then raise exception 'legacy review sync retained';end if;
end $$;
rollback;