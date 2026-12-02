begin;
do $test$
declare p public.products%rowtype; ticket uuid; item record; result jsonb; before_price integer; cfg public.ootd_market_settings%rowtype;
begin
 select * into cfg from public.ootd_market_settings where id;
 if cfg.min_age_days<>30 or cfg.interval_days<>30 or cfg.run_time<>'02:00' or cfg.mode<>'automatic' then raise exception 'Defaults incorrect';end if;
 if has_table_privilege('authenticated','public.ootd_market_settings','UPDATE') or has_function_privilege('authenticated','public.ootd_market_status()','EXECUTE') then raise exception 'Settings exposed';end if;
 select * into p from public.products where status='active' and deleted_at is null limit 1;
 if not found then raise exception 'Missing fixture product';end if;
 -- Rollback-only fixture: permit controlled publication timestamps without changing the production trigger permanently.
 for item in select t.tgname from pg_trigger t join pg_proc fn on fn.oid=t.tgfoid where t.tgrelid='public.products'::regclass and fn.proname='ootd_track_first_publication' loop
  execute format('alter table public.products disable trigger %I',item.tgname);
 end loop;
 delete from public.ootd_market_recommendations where product_id=p.id;
 update public.products set first_published_at=now()-interval '29 days' where id=p.id;
 if exists(select from ootd_private.market_due() where market_due=p.id) then raise exception 'Young product eligible';end if;
 update public.products set first_published_at=now()-interval '31 days' where id=p.id;
 if not exists(select from ootd_private.market_due() where market_due=p.id) then raise exception 'Old product not eligible';end if;
 select * into p from public.products where id=p.id;
 insert into public.ootd_market_recommendations(product_id,product_updated_at,state,checked_at,settings_revision) values(p.id,p.updated_at,'checking',now(),cfg.revision);
 result:=public.ootd_finish_market_daily(p.id,p.updated_at,p.affiliate_url,false,'{"price":12345}');
 if (select price from public.products where id=p.id)<>p.price then raise exception 'Unverified price written';end if;
 update public.ootd_market_recommendations set state='checking',settings_revision=cfg.revision where product_id=p.id;
 result:=public.ootd_finish_market_daily(p.id,p.updated_at,p.affiliate_url,true,'{"price":12345,"title":"Judul contoh produk","description":"Deskripsi fakta produk","sizes":["M"],"colors":["Biru"],"reviews":[]}');
 if (select price from public.products where id=p.id)<>12345 then raise exception 'Verified price not updated';end if;
 if not exists(select from public.products where id=p.id and name='Judul contoh produk' and note='Deskripsi fakta produk' and sizes='["M"]'::jsonb and colors='["Biru"]'::jsonb) then raise exception 'Selected fields not updated';end if;
 if exists(select from ootd_private.market_due() where market_due=p.id) then raise exception 'Interval ignored';end if;
 select * into p from public.products where id=p.id;
 update public.ootd_market_settings set mode='review',fields=array['price'] where id;
 select * into cfg from public.ootd_market_settings where id;
 update public.ootd_market_recommendations set state='checking',settings_revision=cfg.revision,product_updated_at=p.updated_at where product_id=p.id;
 result:=public.ootd_finish_market_daily(p.id,p.updated_at,p.affiliate_url,true,'{"price":54321,"title":"Judul tidak dipilih","sizes":[],"colors":[],"reviews":[]}');
 if (select price from public.products where id=p.id)<>12345 or result->>'outcome'<>'review' then raise exception 'Review mode wrote data';end if;
 if (select market_data ? 'title' from public.ootd_market_recommendations where product_id=p.id) then raise exception 'Unselected title leaked into review';end if;
 update public.ootd_market_recommendations set state='checking' where product_id=p.id;
 update public.ootd_market_settings set enabled=false where id;
 result:=public.ootd_finish_market_daily(p.id,p.updated_at,p.affiliate_url,true,'{"price":98765}');
 if result->>'review_status'<>'stale' or (select price from public.products where id=p.id)<>12345 then raise exception 'Disabled or stale settings accepted';end if;
 if exists(select from ootd_private.market_due()) then raise exception 'Disabled scheduler eligible';end if;
end $test$;
rollback;
