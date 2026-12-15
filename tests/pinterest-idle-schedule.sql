-- Isolated database only. No ticket dispatch. Roll back both switch transitions.
begin;
do $$ begin
 if (select publishing_enabled from public.ootd_pinterest_connection where id) is distinct from false
  or exists(select from public.ootd_pinterest_jobs where state in ('queued','sending'))
 then raise exception 'requires an idle fixture';end if;
end $$;
do $$ begin
 if (select active from cron.job where jobname='ootd-pinterest-publish') is distinct from false then raise exception 'not paused'; end if;
 update public.ootd_pinterest_connection set publishing_enabled=true where id;
 if (select active from cron.job where jobname='ootd-pinterest-publish') is distinct from true then raise exception 'not resumed';end if;
 update public.ootd_pinterest_connection set publishing_enabled=false where id;
 if (select active from cron.job where jobname='ootd-pinterest-publish') is distinct from false then raise exception 'not paused again';end if;
end $$;
rollback;
