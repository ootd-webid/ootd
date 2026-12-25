create function ootd_private.posting_hour_groups()
returns table(channel text,content_kind text,weekday int,hour int,samples bigint,mean_interactions numeric)
language sql stable set search_path='' as $$
with samples as (
 select split_part(p.platform,'_',1) as channel,q.content_kind,
        p.published_at at time zone 'Asia/Jakarta' as posted,
        s.day_one_reactions::numeric+s.day_one_comments::numeric as interactions
 from public.ootd_social_publications p join public.ootd_social_queue q on q.id=p.queue_id
 join public.ootd_meta_engagement_samples s on s.queue_id=p.queue_id and s.remote_id=p.remote_id
 where p.state='published' and p.platform like any(array['facebook_%','instagram_%'])
   and p.published_at>=now()-interval '90 days' and s.day_one_at is not null
 union all
 select 'threads',q.content_kind,q.slot at time zone 'Asia/Jakarta',
        (s.day_one->>'likes')::numeric+(s.day_one->>'replies')::numeric+
        (s.day_one->>'reposts')::numeric+(s.day_one->>'quotes')::numeric
 from public.ootd_threads_queue q join public.ootd_threads_insights s on s.queue_id=q.id and s.remote_id=q.remote_id
 where q.state='published' and q.slot>=now()-interval '90 days' and s.day_one is not null
 )
 select channel,content_kind,extract(isodow from posted)::int as weekday,
        extract(hour from posted)::int as hour,count(*) as samples,round(avg(interactions),2) as mean_interactions
 from samples where interactions is not null group by 1,2,3,4
$$;
revoke all on function ootd_private.posting_hour_groups() from public,anon,authenticated,service_role;

create function public.ootd_posting_hour_evidence() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or public.ootd_team_owner() is distinct from true then
  raise exception 'owner_required' using errcode='42501';
 end if;
 return jsonb_build_object(
  'groups',coalesce((select jsonb_agg(to_jsonb(g) order by channel,content_kind,weekday,hour) from ootd_private.posting_hour_groups() g),'[]'::jsonb),
  'meta_fresh',exists(select 1 from public.ootd_meta_engagement_control where id and state in ('ready','partial') and finished_at>=now()-interval '24 hours'),
  'threads_fresh',exists(select 1 from public.ootd_threads_insights_control where id and state in ('ready','partial') and checked_at>=now()-interval '24 hours')
 );
end $$;
revoke all on function public.ootd_posting_hour_evidence() from public,anon,authenticated;
grant execute on function public.ootd_posting_hour_evidence() to authenticated;
