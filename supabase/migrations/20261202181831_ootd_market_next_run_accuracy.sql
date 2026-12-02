create or replace function public.ootd_market_status() returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('settings',to_jsonb(cfg),'eligible',(select count(*) from ootd_private.market_due()),
 'next_check',case when cfg.enabled then ((now() at time zone 'Asia/Jakarta')::date+cfg.run_time::time+case when (now() at time zone 'Asia/Jakarta')::time>=cfg.run_time::time or exists(select from public.ootd_market_daily_runs where day=(now() at time zone 'Asia/Jakarta')::date) then interval '1 day' else interval '0 days' end) at time zone 'Asia/Jakarta' else null end,
 'history',coalesce((select jsonb_agg(x) from (select id,product_name,checked_at,outcome from public.ootd_market_sync_log order by checked_at desc limit 20)x),'[]'::jsonb))
 from public.ootd_market_settings cfg where id
$$;
