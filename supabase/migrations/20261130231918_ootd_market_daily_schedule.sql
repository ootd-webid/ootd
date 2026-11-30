select cron.schedule('ootd-market-daily','0 19 * * *','select public.ootd_enqueue_market_daily()');
