alter table public.ootd_social_queue add column archived_at timestamptz;
create function public.ootd_social_lifecycle(target uuid,expected_revision bigint,operation text,new_slot timestamptz default null) returns text language plpgsql security definer set search_path='' as $$
declare q public.ootd_social_queue%rowtype; cfg public.ootd_social_settings%rowtype; result text; replacement uuid;
begin
 perform pg_advisory_xact_lock(704481122::bigint);
 select * into q from public.ootd_social_queue where id=target for update;
 if not found or q.state='deleted' then return 'not_found';end if;
 if expected_revision is null or q.revision<>expected_revision then return 'conflict';end if;
 if q.slot>now() then return 'not_overdue';end if;
 if operation='archive' then
  if q.archived_at is not null then return 'conflict';end if;
  update public.ootd_social_queue set state='skipped',archived_at=now() where id=q.id;
  insert into public.ootd_social_events(event) values('draft_skipped');
  return 'ok';
 elsif operation<>'reschedule' then return 'invalid_operation';end if;
 if new_slot is null or not isfinite(new_slot) or new_slot<=now() or new_slot>now()+interval '90 days' or new_slot<>date_trunc('minute',new_slot) then return 'slot_invalid';end if;
 if exists(select 1 from public.ootd_social_queue where platform=q.platform and slot=new_slot) then return 'slot_used';end if;
 select * into cfg from public.ootd_social_settings where id=true;
 q.slot:=new_slot;
 if not ootd_private.social_draft_matches(cfg,q) then return 'schedule_changed';end if;
 if exists(select 1 from public.ootd_social_queue other where other.id<>q.id and other.product_id=q.product_id and other.state<>'deleted' and split_part(other.platform,'_',1)=split_part(q.platform,'_',1) and abs(extract(epoch from (other.slot-new_slot)))<coalesce((cfg.calendar->>'cooldown')::int,1)*86400) then return 'cooldown';end if;
 result:=public.ootd_social_mutate_draft(target,expected_revision,'edit',null,null);
 if result<>'ok' then return result;end if;
 select * into q from public.ootd_social_queue where id=target;
 update public.ootd_social_queue set state='deleted',caption='',affiliate_url='',product_id=null,product_name='Draf dijadwalkan ulang',media_paths='{}',comment_hashtags='{}' where id=target;
 insert into public.ootd_social_queue(platform,slot,product_id,product_name,caption,affiliate_url,content_kind,media_paths,comment_hashtags,edited_at)
 values(q.platform,new_slot,q.product_id,q.product_name,q.caption,q.affiliate_url,q.content_kind,q.media_paths,q.comment_hashtags,now()) returning id into replacement;
 insert into public.ootd_social_events(event) values('draft_created');
 return 'ok';
end $$;
revoke all on function public.ootd_social_lifecycle(uuid,bigint,text,timestamptz) from public,anon,authenticated;
grant execute on function public.ootd_social_lifecycle(uuid,bigint,text,timestamptz) to service_role;
