select cron.schedule('ootd-cover-automation','* * * * *','select public.ootd_cover_tick()');
