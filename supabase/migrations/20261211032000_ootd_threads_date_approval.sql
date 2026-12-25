create table ootd_private.threads_date_override (
 day date primary key,
 original_time text not null,
 approved_time text not null,
 approved_by uuid not null,
 approved_at timestamptz not null default now()
);
revoke all on ootd_private.threads_date_override from public,anon,authenticated,service_role;

create function ootd_private.threads_times_on(day_arg date, base_times text[]) returns text[]
language sql stable security definer set search_path='' as $$
 select coalesce((select array_agg(
  case when t.tm=o.original_time and not(o.approved_time=any(base_times)) then o.approved_time else t.tm end
  order by t.n)
 from unnest(base_times) with ordinality t(tm,n)
 left join ootd_private.threads_date_override o on o.day=day_arg),base_times)
$$;
revoke all on function ootd_private.threads_times_on(date,text[]) from public,anon,authenticated;
grant execute on function ootd_private.threads_times_on(date,text[]) to service_role;

-- Retain slot ordinal and content style. Apply overrides to planning and to publish-time eligibility.
do $$
declare def text; f regprocedure;
 old_condition text:=$old$to_char(q.slot at time zone 'Asia/Jakarta','HH24:MI')=any(s.times)$old$;
 new_condition text:=$new$to_char(q.slot at time zone 'Asia/Jakarta','HH24:MI')=any(ootd_private.threads_times_on((q.slot at time zone 'Asia/Jakarta')::date,s.times))$new$;
begin
 def:=pg_get_functiondef('public.ootd_threads_plan_tick()'::regprocedure);
 if position('unnest(cfg.times)' in def)=0 then raise exception 'Unexpected Threads planner';end if;
 execute replace(def,'unnest(cfg.times)','unnest(ootd_private.threads_times_on(d.day::date,cfg.times))');
 foreach f in array array['public.ootd_threads_begin(uuid,bigint)'::regprocedure,'public.ootd_threads_tick()'::regprocedure] loop
  def:=pg_get_functiondef(f);
  if position(old_condition in def)=0 then raise exception 'Unexpected Threads eligibility';end if;
  execute replace(def,old_condition,new_condition);
 end loop;
end $$;

create function public.ootd_threads_time_recommendations(target_date date) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare cfg public.ootd_threads_strategy%rowtype; proposals jsonb;
begin
 if auth.uid() is null or public.ootd_team_owner() is distinct from true then raise exception 'owner_required' using errcode='42501';end if;
 select * into cfg from public.ootd_threads_strategy where id;
 if target_date is null or target_date not between (now() at time zone 'Asia/Jakarta')::date+2 and (now() at time zone 'Asia/Jakarta')::date+30
 or not cfg.enabled or exists(select 1 from ootd_private.threads_date_override o where o.day=target_date)
 or not exists(select 1 from public.ootd_threads_insights_control where id and state in ('ready','partial') and checked_at>=now()-interval '24 hours') then
  return jsonb_build_object('revision',cfg.revision,'proposals','[]'::jsonb);
 end if;
 with slots as (
  select t.tm,case when public.ootd_threads_style(target_date,t.n::int,cardinality(cfg.times)) in ('soft','direct') then 'photo' else 'text' end as kind
  from unnest(cfg.times) with ordinality t(tm,n)
 ), groups as (
  select g.* from ootd_private.posting_hour_groups() g
  where g.channel='threads' and g.weekday=extract(isodow from target_date)::int and samples>=3
 ), ranked as (
  select g.*,rank() over(partition by content_kind order by mean_interactions desc) as ranking,
   count(*) over(partition by content_kind,mean_interactions) as tied
  from groups g
 ), candidates as (
  select s.tm as before_time,lpad(best.hour::text,2,'0')||substr(s.tm,3) as after_time,s.kind,
   base.samples as base_samples,best.samples as new_samples,
   base.mean_interactions as base_mean,best.mean_interactions as new_mean
  from slots s join groups base on base.content_kind=s.kind and base.hour=split_part(s.tm,':',1)::int
  join ranked best on best.content_kind=s.kind and best.ranking=1 and best.tied=1
  where best.hour<>base.hour and best.mean_interactions>=base.mean_interactions*1.2 and best.mean_interactions-base.mean_interactions>=1
 )
 select coalesce(jsonb_agg(to_jsonb(c) order by c.before_time),'[]'::jsonb) into proposals from candidates c
 where not(c.after_time=any(cfg.times))
  and not exists(select 1 from public.ootd_threads_queue q where q.slot=(target_date+c.after_time::time) at time zone 'Asia/Jakarta')
  and not exists(select 1 from public.ootd_threads_queue q where q.slot=(target_date+c.before_time::time) at time zone 'Asia/Jakarta'
    and (q.source<>'auto' or q.state not in ('queued','generating') or q.ticket is not null or q.remote_id is not null or q.publish_attempts<>0));
 return jsonb_build_object('revision',cfg.revision,'proposals',proposals);
end $$;
revoke all on function public.ootd_threads_time_recommendations(date) from public,anon,authenticated;
grant execute on function public.ootd_threads_time_recommendations(date) to authenticated;

create function public.ootd_approve_threads_time(target_date date, before_time text, after_time text, expected bigint) returns boolean
language plpgsql security definer set search_path='' as $$
declare evidence jsonb; old_slot timestamptz; new_slot timestamptz;
begin
 if auth.uid() is null or public.ootd_team_owner() is distinct from true then raise exception 'owner_required' using errcode='42501';end if;
 perform pg_advisory_xact_lock(704481123::bigint);
 perform pg_advisory_xact_lock(704481124::bigint);
 perform 1 from public.ootd_threads_strategy where id and enabled and revision=expected for update;
 if not found then return false;end if;
 evidence:=public.ootd_threads_time_recommendations(target_date);
 if not exists(select 1 from jsonb_array_elements(evidence->'proposals') j
  where j->>'before_time'=before_time and j->>'after_time'=after_time) then return false;end if;
 old_slot:=(target_date+before_time::time) at time zone 'Asia/Jakarta';
 new_slot:=(target_date+after_time::time) at time zone 'Asia/Jakarta';
 perform 1 from public.ootd_threads_queue where slot=old_slot for update;
 if found then
  update public.ootd_threads_queue set slot=new_slot,updated_at=now() where slot=old_slot and source='auto'
   and state in ('queued','generating') and ticket is null and remote_id is null and publish_attempts=0;
  if not found then return false;end if;
 end if;
 insert into ootd_private.threads_date_override(day,original_time,approved_time,approved_by) values(target_date,before_time,after_time,auth.uid());
 return true;
exception when unique_violation then return false;
end $$;
revoke all on function public.ootd_approve_threads_time(date,text,text,bigint) from public,anon,authenticated;
grant execute on function public.ootd_approve_threads_time(date,text,text,bigint) to authenticated;
