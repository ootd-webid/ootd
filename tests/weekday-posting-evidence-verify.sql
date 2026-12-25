-- Rollback-only fixture. No provider calls or real queue mutation.
insert into ootd_private.threads_date_override(day,original_time,approved_time,approved_by)
values ('2026-12-11','12:00','14:00','00000000-0000-0000-0000-000000000001');
do $$
begin
 if ootd_private.threads_times_on('2026-12-11',array['08:00','12:00','16:00']) is distinct from array['08:00','14:00','16:00'] then
  raise exception 'Override did not preserve slot ordinal';
 end if;
 if ootd_private.threads_times_on('2026-12-12',array['08:00','12:00','16:00']) is distinct from array['08:00','12:00','16:00'] then
  raise exception 'Override leaked to another day';
 end if;
 perform * from ootd_private.posting_hour_groups();
 if has_function_privilege('anon','public.ootd_posting_hour_evidence()','EXECUTE')
  or has_function_privilege('anon','public.ootd_approve_threads_time(date,text,text,bigint)','EXECUTE') then
  raise exception 'Owner operation exposed to anon';
 end if;
end $$;
