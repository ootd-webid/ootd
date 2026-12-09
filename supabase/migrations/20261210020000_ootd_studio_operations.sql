-- P2.2 read-only operational view; no scheduler or publication writes.
create function ootd_private.studio_slot_receipts(lo timestamptz,hi timestamptz)
returns table(id text,channel text,kind text,slot timestamptz,title text,stage text,angle text,delivery text,story text,comment_status text,audio text)
language sql stable set search_path='' as $slots$
 select q.id::text,split_part(q.platform,'_',1),q.content_kind,q.slot,q.product_name,p.funnel_stage,p.angle,
 case when r.state='published' and nullif(r.remote_id,'') is not null then 'published'
 when r.state='published' or r.state='uncertain' then 'uncertain'
 when r.state='failed' then 'failed'
 when q.state<>'draft' then 'cancelled'
 when r.queue_id is not null then 'processing'
 when q.slot<now()-interval '15 minutes' then 'overdue' else 'scheduled' end,
 case when s.queue_id is null then 'not_recorded' when s.state='published' and nullif(s.remote_id,'') is not null then 'published'
 when s.state='published' then 'uncertain' when s.state='ready' and not exists(select 1 from storage.objects o where o.bucket_id='ootd-story-media' and o.name=s.asset_path) then 'missing_asset' else s.state end,
 case when r.queue_id is null then 'not_recorded' when r.comment_state='uncertain' or r.link_comment_state='uncertain' then 'uncertain'
 when r.comment_verification_code is not null and r.comment_verified_at is not null then r.comment_verification_code
 when r.comment_state='published' or r.link_comment_state='published' then 'receipt_only' else coalesce(r.comment_state,'not_recorded') end,
 'not_applicable'
 from public.ootd_social_queue q
 left join public.ootd_social_publications r on r.queue_id=q.id and r.draft_revision=q.revision
 left join public.ootd_story_jobs s on s.queue_id=q.id and s.draft_revision=q.revision
 left join public.ootd_content_plans p on p.slot=q.slot and p.surface=(case when q.editorial then split_part(q.platform,'_',1)||'_editorial' else q.platform end) and p.commercial=(not q.editorial)
 where q.slot>=lo and q.slot<hi and (q.archived_at is null or r.queue_id is not null)
 union all
 select t.id::text,'threads',t.content_kind,t.slot,coalesce(nullif(t.topic,''),t.product_name),p.funnel_stage,p.angle,
 case when t.state='published' and nullif(t.remote_id,'') is not null then 'published' when t.state in ('published','uncertain') then 'uncertain'
 when t.state in ('failed','cancelled') then t.state when t.state='queued' and t.slot<now()-interval '15 minutes' then 'overdue' when t.state='queued' then 'scheduled' else 'processing' end,
 'not_applicable','not_applicable','not_applicable'
 from public.ootd_threads_queue t left join public.ootd_content_plans p on p.surface='threads' and p.slot=t.slot and t.source='auto' and p.commercial=(t.product_id is not null)
 where t.slot>=lo and t.slot<hi
 union all
 select j.day::text,'journal','article',j.slot,coalesce(a.title,'Artikel harian'),p.funnel_stage,p.angle,
 case when j.state='published' and a.status='published' and a.published_at is not null then 'published'
 when j.state='published' then 'uncertain' when j.state in ('failed','cancelled') then j.state when j.state='ready' and j.slot<now()-interval '15 minutes' then 'overdue' when j.state='ready' then 'scheduled' else 'processing' end,
 'not_applicable','not_applicable',
 case when n.id is null then 'not_recorded' when n.state='ready' and not exists(select 1 from storage.objects o where o.bucket_id='ootd-journal-audio' and o.name=n.storage_path) then 'missing_asset' else n.state end
 from public.ootd_journal_jobs j left join public.ootd_journal_articles a on a.id=j.article_id
 left join public.ootd_journal_audio_jobs n on n.article_id=a.id and n.article_revision=a.narration_revision
 left join public.ootd_content_plans p on p.surface='journal' and p.slot=j.slot
 where j.slot>=lo and j.slot<hi
$slots$;
revoke all on function ootd_private.studio_slot_receipts(timestamptz,timestamptz) from public,anon,authenticated,service_role;

create function public.ootd_studio_operations_day(day_value date) returns jsonb language plpgsql stable security definer set search_path='' as $day$
declare today date:=(now() at time zone 'Asia/Jakarta')::date; items jsonb; attention jsonb; totals jsonb;
begin
 if auth.uid() is null or public.ootd_team_owner() is distinct from true then raise exception 'owner_required' using errcode='42501';end if;
 if day_value is null or day_value<today-90 or day_value>today+90 then raise exception 'invalid_day' using errcode='22023';end if;
 with rows as materialized (select * from ootd_private.studio_slot_receipts(day_value::timestamp at time zone 'Asia/Jakarta',(day_value+1)::timestamp at time zone 'Asia/Jakarta'))
 select coalesce((select jsonb_agg(to_jsonb(x) order by x.slot,x.channel,x.id) from (select * from rows order by slot,channel,id limit 200)x),'[]'::jsonb),
 jsonb_build_object('total',count(*),'published',count(*) filter(where delivery='published'),'attention',count(*) filter(where delivery in ('failed','uncertain','overdue')),'cancelled',count(*) filter(where delivery='cancelled')) into items,totals from rows;
 -- Recent unresolved delivery and secondary receipts, never a command to resend.
 select coalesce(jsonb_agg(to_jsonb(x) order by x.priority,x.slot,x.channel,x.id),'[]'::jsonb) into attention from (
 select r.*,case when delivery='uncertain' or story='uncertain' or comment_status='uncertain' then 0 when delivery in ('failed','overdue') then 1 else 2 end priority
 from ootd_private.studio_slot_receipts(now()-interval '7 days',now()+interval '24 hours') r
 where delivery in ('failed','uncertain','overdue') or (delivery<>'cancelled' and (story in ('failed','uncertain','missing_asset') or comment_status='uncertain' or audio in ('failed','missing_asset')))
 order by priority,slot,channel,id limit 30)x;
 return jsonb_build_object('as_of',now(),'day',day_value,'rows',items,'totals',totals,'attention',attention);
end $day$;
revoke all on function public.ootd_studio_operations_day(date) from public,anon,authenticated,service_role;
grant execute on function public.ootd_studio_operations_day(date) to authenticated;

-- Team activity counts recorded events rather than inferred productivity or sales.
create function public.ootd_studio_team_activity_report() returns jsonb language plpgsql stable security definer set search_path='' as $team$
declare rows jsonb;
begin
 if auth.uid() is null or public.ootd_team_owner() is distinct from true then raise exception 'owner_required' using errcode='42501';end if;
 select coalesce(jsonb_agg(to_jsonb(x) order by x.events desc,x.actor_id),'[]'::jsonb) into rows from (
 select a.actor_id,count(*) events,count(*) filter(where a.action='create') created,count(*) filter(where a.action='update') updated,
 count(*) filter(where a.action in ('photo','video')) media,count(*) filter(where a.action='copy_caption') copies,max(a.created_at) last_activity
 from public.catalog_activity a where a.actor_id is not null and a.created_at>=now()-interval '30 days' group by a.actor_id
 order by count(*) desc,a.actor_id limit 500)x;
 return jsonb_build_object('as_of',now(),'days',30,'rows',rows);
end $team$;
revoke all on function public.ootd_studio_team_activity_report() from public,anon,authenticated,service_role;
grant execute on function public.ootd_studio_team_activity_report() to authenticated;
