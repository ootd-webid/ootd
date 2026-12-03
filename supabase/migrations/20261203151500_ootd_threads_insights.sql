-- Read-only analytics. Separate from the publisher; no schedule or publication changes.
create table public.ootd_threads_insights_control(
 id boolean primary key default true check(id),
 ticket uuid,dispatched_at timestamptz,claimed_at timestamptz,checked_at timestamptz,
 state text not null default 'idle' check(state in ('idle','syncing','ready','partial','permission_missing','error')),
 error_code text
);
insert into public.ootd_threads_insights_control(id) values(true);
create table public.ootd_threads_insights(
 queue_id uuid primary key references public.ootd_threads_queue(id) on delete cascade,
 remote_id text not null check(remote_id~'^[0-9]{1,100}$'),
 last_attempt_at timestamptz,
 observed_at timestamptz,
 metrics jsonb,
 day_one_at timestamptz,
 day_one jsonb,
 error_code text,
 check((metrics is null)=(observed_at is null)),
 check((day_one is null)=(day_one_at is null))
);
alter table public.ootd_threads_insights_control enable row level security;
alter table public.ootd_threads_insights enable row level security;
revoke all on public.ootd_threads_insights_control,public.ootd_threads_insights from public,anon,authenticated;
grant select,update on public.ootd_threads_insights_control to service_role;
grant select,insert,update on public.ootd_threads_insights to service_role;
create function public.ootd_threads_insights_dispatch() returns boolean language plpgsql security definer set search_path='' as $$
declare t uuid;
begin
 if not pg_try_advisory_xact_lock(704481125::bigint) then return false;end if;
 if not exists(select 1 from public.ootd_threads_connection where id and state='valid' and expires_at>now()) then return false;end if;
 if not exists(select 1 from public.ootd_threads_queue where state='published' and remote_id~'^[0-9]{1,100}$' and updated_at>now()-interval '30 days') then return false;end if;
 update public.ootd_threads_insights_control set ticket=gen_random_uuid(),dispatched_at=now(),claimed_at=null,state='syncing'
 where id and (dispatched_at is null or dispatched_at<now()-interval '5 minutes') returning ticket into t;
 if not found then return false;end if;
 perform net.http_post(url:='https://iwpnvfoyjxhgaiegnaza.supabase.co/functions/v1/ootd-social',headers:=jsonb_build_object('Content-Type','application/json','x-ootd-threads-ticket',t::text),body:='{"action":"insights"}'::jsonb,timeout_milliseconds:=90000);
 return true;
end $$;
create function public.ootd_threads_insights_claim(run_ticket uuid) returns jsonb language plpgsql security invoker set search_path='' as $$
declare items jsonb; rev bigint;
begin
 update public.ootd_threads_insights_control set claimed_at=now() where id and ticket=run_ticket and claimed_at is null and dispatched_at>now()-interval '3 minutes';
 if not found then return null;end if;
 select revision into rev from public.ootd_threads_connection where id and state='valid' and expires_at>now();
 if not found then return null;end if;
 with candidates as (
  select q.id,q.remote_id from public.ootd_threads_queue q left join public.ootd_threads_insights i on i.queue_id=q.id
  where q.state='published' and q.remote_id~'^[0-9]{1,100}$' and q.updated_at>now()-interval '30 days'
   and (i.last_attempt_at is null or i.last_attempt_at<now()-case when q.updated_at>now()-interval '28 hours' then interval '1 hour' else interval '12 hours' end)
  order by (q.updated_at between now()-interval '28 hours' and now()-interval '24 hours' and i.day_one is null) desc,i.last_attempt_at nulls first,q.updated_at desc limit 4
 ), touched as (
  insert into public.ootd_threads_insights(queue_id,remote_id,last_attempt_at) select id,remote_id,now() from candidates
  on conflict(queue_id) do update set last_attempt_at=excluded.last_attempt_at
  returning queue_id,remote_id
 )
 select coalesce(jsonb_agg(jsonb_build_object('queue_id',queue_id,'remote_id',remote_id)),'[]'::jsonb) into items from touched;
 return jsonb_build_object('revision',rev,'items',items);
end $$;
create function public.ootd_threads_insights_record(run_ticket uuid,target uuid,post_id text,metric_values jsonb,reason text) returns boolean language plpgsql security invoker set search_path='' as $$
declare published timestamptz; key text; v jsonb; eligible boolean;
begin
 if not exists(select 1 from public.ootd_threads_insights_control where id and ticket=run_ticket and claimed_at>now()-interval '3 minutes') then return false;end if;
 select updated_at into published from public.ootd_threads_queue where id=target and remote_id=post_id and state='published';
 if not found then return false;end if;
 if metric_values is null then
  if reason is null or reason!~'^[a-z0-9_]{1,80}$' then return false;end if;
  update public.ootd_threads_insights set error_code=reason where queue_id=target and remote_id=post_id;return found;
 end if;
 if jsonb_typeof(metric_values)<>'object' or not metric_values ?& array['views','likes','replies','reposts','quotes','shares'] then return false;end if;
 for key,v in select * from jsonb_each(metric_values) loop
  if key not in ('views','likes','replies','reposts','quotes','shares') or (v<>'null'::jsonb and (jsonb_typeof(v)<>'number' or v::text!~'^[0-9]{1,15}$')) then return false;end if;
 end loop;
 if not exists(select 1 from jsonb_each(metric_values) e where e.value<>'null'::jsonb) then return false;end if;
 eligible:=published between now()-interval '28 hours' and now()-interval '24 hours' and (metric_values->>'views') is not null and (metric_values->>'likes') is not null and (metric_values->>'replies') is not null and (metric_values->>'reposts') is not null and (metric_values->>'quotes') is not null;
 update public.ootd_threads_insights set observed_at=now(),metrics=metric_values,error_code=null,
 day_one=case when day_one is null and eligible then metric_values else day_one end,
 day_one_at=case when day_one_at is null and eligible then now() else day_one_at end
 where queue_id=target and remote_id=post_id;
 return found;
end $$;
create function public.ootd_threads_insights_finish(run_ticket uuid,outcome text,reason text) returns boolean language plpgsql security invoker set search_path='' as $$
begin
 if outcome not in ('ready','partial','permission_missing','error','idle') or (reason is not null and reason!~'^[a-z0-9_]{1,80}$') then return false;end if;
 update public.ootd_threads_insights_control set state=outcome,error_code=reason,checked_at=now(),ticket=null
 where id and ticket=run_ticket and claimed_at>now()-interval '3 minutes';
 return found;
end $$;
-- Age-matched 24–28h observations, last 30 days, automatic posts only. Shares
-- are optional in Meta's response and not used in the comparable interaction measure.
create function public.ootd_threads_insights_groups() returns jsonb language sql stable security invoker set search_path='' as $$
 with observed as (
  select q.style,q.topic,to_char(q.slot at time zone 'Asia/Jakarta','HH24:MI') as hour,
   (i.day_one->>'views')::numeric as views,
   (i.day_one->>'likes')::numeric+(i.day_one->>'replies')::numeric+(i.day_one->>'reposts')::numeric+(i.day_one->>'quotes')::numeric as interactions
  from public.ootd_threads_insights i join public.ootd_threads_queue q on q.id=i.queue_id
  where q.state='published' and q.source='auto' and i.day_one_at>now()-interval '30 days' and i.day_one is not null
 ), expanded as (
  select v.dimension,v.label,o.views,o.interactions from observed o cross join lateral(values('style',o.style),('hour',o.hour),('topic',o.topic)) v(dimension,label)
 ), grouped as (
  select dimension,label,count(*) as samples,round(avg(views),1) as avg_views,round(avg(interactions),1) as avg_interactions,
   case when sum(views)>0 then round(sum(interactions)*100/sum(views),2) else null end as interactions_per_100_views
  from expanded group by dimension,label
 )
 select coalesce(jsonb_agg(to_jsonb(g) order by dimension,samples desc,label),'[]'::jsonb) from grouped g
$$;
create function public.ootd_threads_insights_report() returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object(
 'sync',(select jsonb_build_object('state',state,'checked_at',checked_at,'error_code',error_code) from public.ootd_threads_insights_control where id),
 'posts',coalesce((select jsonb_agg(to_jsonb(p) order by p.slot desc) from (
  select q.id,q.slot,q.style,q.topic,q.source,q.caption,q.remote_id,i.metrics,i.observed_at,i.day_one_at,i.error_code
  from public.ootd_threads_queue q left join public.ootd_threads_insights i on i.queue_id=q.id
  where q.state='published' and q.updated_at>now()-interval '30 days' order by q.slot desc limit 150
 ) p),'[]'::jsonb),
 'groups',public.ootd_threads_insights_groups()
 )
$$;
revoke all on function public.ootd_threads_insights_dispatch(),public.ootd_threads_insights_claim(uuid),public.ootd_threads_insights_record(uuid,uuid,text,jsonb,text),public.ootd_threads_insights_finish(uuid,text,text),public.ootd_threads_insights_groups(),public.ootd_threads_insights_report() from public,anon,authenticated,service_role;
grant execute on function public.ootd_threads_insights_dispatch(),public.ootd_threads_insights_claim(uuid),public.ootd_threads_insights_record(uuid,uuid,text,jsonb,text),public.ootd_threads_insights_finish(uuid,text,text),public.ootd_threads_insights_groups(),public.ootd_threads_insights_report() to service_role;
select cron.schedule('ootd-threads-insights','*/30 * * * *','select public.ootd_threads_insights_dispatch()');
