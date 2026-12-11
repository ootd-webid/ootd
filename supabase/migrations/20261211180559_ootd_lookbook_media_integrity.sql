-- Lookbook finalization: prepare compatible social assets without AI or extra scheduling.
CREATE OR REPLACE FUNCTION ootd_private.social_media_refs(retain boolean)
 RETURNS TABLE(bucket text, path text, purpose text, slot timestamp with time zone)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select distinct case when q.content_kind='reels' then 'product-videos' else 'fashion-images' end,
 case when q.content_kind='photo' and coalesce(i.alt,'') like 'Visual AI:%' and coalesce(i.alt,'') not like 'Visual AI: Lookbook · %'
      then case when cardinality(v.paths)=1 then v.paths[1] else x.path end else x.path end,
 case when q.content_kind='reels' then 'reels' else 'feed' end,q.slot
 from public.ootd_social_queue q
 join public.products p on p.id=q.product_id
 left join public.ootd_social_publications pub on pub.queue_id=q.id
 cross join lateral unnest(q.media_paths) x(path)
 left join public.product_images i on i.product_id=q.product_id and i.url=x.path
 cross join lateral (select public.ootd_cover_social_media(q.product_id,q.content_kind) as paths) v
 where q.content_kind in ('reels','photo','multi','stories')
 and (
  (q.state='draft' and q.archived_at is null and p.status='active' and p.deleted_at is null
   and q.slot>=now()-interval '15 minutes' and q.slot<now()+interval '72 hours'
   and (pub.state is null or pub.state in ('queued','preparing','retry','sending','submitted')))
  or pub.state in ('queued','preparing','retry','sending','submitted','uncertain')
  or (retain and (
   (pub.state='published' and coalesce(pub.published_at,pub.updated_at)>now()-interval '1 hour')
   or (pub.state='failed' and pub.updated_at>now()-interval '24 hours')
   or (pub.state is null and q.state='draft' and q.archived_at is null and q.slot<now() and q.slot>now()-interval '24 hours')
  ))
 )
 and (
  (q.content_kind='reels' and x.path=any(coalesce(nullif(p.video_paths,'{}'),case when p.video_path is null then '{}'::text[] else array[p.video_path] end)))
  or (q.content_kind<>'reels' and (i.url is not null or x.path=any(v.paths)))
  or (retain and pub.state in ('queued','preparing','retry','sending','submitted','uncertain','published','failed'))
 )
 union
 select distinct 'fashion-images'::text,
 case when coalesce(i.alt,'') like 'Visual AI:%' and coalesce(i.alt,'') not like 'Visual AI: Lookbook · %' and cardinality(v.paths)=1 then v.paths[1] else x.path end,
 'feed'::text,q.slot
 from public.ootd_threads_queue q
 join public.products p on p.id=q.product_id and p.status='active' and p.deleted_at is null and p.affiliate_url=q.affiliate_url
 cross join lateral unnest(q.media_paths) x(path)
 left join public.product_images i on i.product_id=q.product_id and i.url=x.path
 cross join lateral (select public.ootd_cover_social_media(q.product_id,'photo') as paths) v
 where q.content_kind='photo'
 and ((q.state in ('generating','queued','preparing') and q.slot>=now()-interval '15 minutes' and q.slot<now()+interval '72 hours')
 or (q.state='failed' and q.error_code='social_rendition_pending' and q.remote_id is null and q.slot>now()-interval '24 hours')
 or (retain and (q.state in ('sending','uncertain') or (q.state='published' and q.updated_at>now()-interval '1 hour'))))
 and ((i.url is not null and (coalesce(i.alt,'') not like 'Visual AI:%' or i.alt like 'Visual AI: Lookbook · %')) or x.path=any(v.paths) or (coalesce(i.alt,'') like 'Visual AI:%' and coalesce(i.alt,'') not like 'Visual AI: Lookbook · %' and cardinality(v.paths)=1))


 union
 select distinct 'product-videos'::text,x.path,q.video_rendition_profile,q.slot
 from public.ootd_threads_queue q
 join public.products p on p.id=q.product_id
 cross join lateral unnest(q.media_paths) x(path)
 where q.content_kind='reels' and (
  (p.status='active' and p.deleted_at is null and p.affiliate_url=q.affiliate_url
   and x.path=any(coalesce(nullif(p.video_paths,'{}'),case when p.video_path is null then '{}'::text[] else array[p.video_path] end))
   and ((q.state in ('generating','queued','preparing') and q.slot>=now()-interval '15 minutes' and q.slot<now()+interval '72 hours')
    or (q.state='failed' and q.error_code='social_rendition_pending' and q.remote_id is null and q.slot>now()-interval '24 hours')))
  or (retain and (q.state in ('sending','uncertain') or (q.state='published' and q.updated_at>now()-interval '1 hour')))
 )
 union
 -- Prepare a replacement for recent unresolved legacy videos without changing their publication state.
 select distinct 'product-videos'::text,x.path,'threads_video'::text,q.slot
 from public.ootd_threads_queue q join public.products p on p.id=q.product_id
 cross join lateral unnest(q.media_paths) x(path)
 where q.content_kind='reels' and q.video_rendition_profile='reels'
 and q.state in ('failed','uncertain') and q.updated_at>now()-interval '24 hours'
 and q.remote_id is null and p.status='active' and p.deleted_at is null
 and p.affiliate_url=q.affiliate_url
 and x.path=any(coalesce(nullif(p.video_paths,'{}'),case when p.video_path is null then '{}'::text[] else array[p.video_path] end))
 union
 -- Keep one compatible social rendition for every current Lookbook photo.
 -- Scheduled posts still have priority; the existing storage budget and cleanup rules remain.
 select 'fashion-images'::text,i.url,'feed'::text,now()+interval '7 days'
 from public.product_images i
 join public.products p on p.id=i.product_id and p.status='active' and p.deleted_at is null
 join storage.objects o on o.bucket_id='fashion-images' and o.name=i.url
 where i.alt like 'Visual AI: Lookbook · %' and i.url=p.id::text||'/'||i.id::text||'-1080.webp'
$function$;

-- Only a current and fully rendered photo is a safe replacement for an unsent draft.
create or replace function ootd_private.lookbook_ready_photo(target uuid,channel text,excluded uuid)
returns text language sql stable security invoker set search_path='' as $$
 select i.url from public.product_images i
 join public.products p on p.id=i.product_id and p.status='active' and p.deleted_at is null
 join storage.objects source on source.bucket_id='fashion-images' and source.name=i.url
 join public.ootd_social_media_jobs j on j.source_object=source.id and j.source_version=source.updated_at and j.source_bucket=source.bucket_id and j.source_path=source.name and j.purpose='feed' and j.state='ready'
 join storage.objects output on output.bucket_id='ootd-social-media' and output.name=j.output_path
 where i.product_id=target and i.alt like 'Visual AI: Lookbook · %'
 and i.url=target::text||'/'||i.id::text||'-1080.webp'
 order by case when channel='threads' then (select max(q.slot) from public.ootd_threads_queue q where q.product_id=target and q.id<>excluded and q.state not in ('failed','cancelled') and i.url=any(q.media_paths))
 else (select max(q.slot) from public.ootd_social_queue q where q.product_id=target and q.id<>excluded and split_part(q.platform,'_',1)=channel and q.archived_at is null and q.state<>'deleted' and i.url=any(q.media_paths)) end nulls first,i.position,i.id
 limit 1
$$;
revoke all on function ootd_private.lookbook_ready_photo(uuid,text,uuid) from public,anon,authenticated;
grant execute on function ootd_private.lookbook_ready_photo(uuid,text,uuid) to service_role;

create or replace function ootd_private.lookbook_reconcile_drafts(target uuid)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare d record;replacement text;meta_count int:=0;threads_count int:=0;
begin
 -- Never modify a remote publication receipt, an in-flight send, editorial copy, reels, or text.
 for d in select q.id,q.platform from public.ootd_social_queue q
 join public.products p on p.id=q.product_id and p.status='active' and p.deleted_at is null and p.affiliate_url=q.affiliate_url
 where q.product_id=target and q.slot>now() and q.state='draft' and q.archived_at is null and not q.editorial
 and q.content_kind in ('photo','multi')
 and not exists(select 1 from public.ootd_social_publications pub where pub.queue_id=q.id)
 and (cardinality(q.media_paths)=0 or exists(select 1 from unnest(q.media_paths) x(path) where not exists(select 1 from public.product_images i where i.product_id=target and i.url=x.path and i.alt like 'Visual AI: Lookbook · %')))
 order by q.slot,q.id for update of q skip locked
 loop
  replacement:=ootd_private.lookbook_ready_photo(target,split_part(d.platform,'_',1),d.id);
  if replacement is not null then
   update public.ootd_social_queue set media_paths=array[replacement],content_kind='photo',edited_at=now()
   where id=d.id and state='draft' and not exists(select 1 from public.ootd_social_publications pub where pub.queue_id=d.id);
   if found then meta_count:=meta_count+1;end if;
  end if;
 end loop;
 for d in select q.id from public.ootd_threads_queue q
 join public.products p on p.id=q.product_id and p.status='active' and p.deleted_at is null and p.affiliate_url=q.affiliate_url
 where q.product_id=target and q.slot>now() and q.state='queued' and q.content_kind='photo'
 and q.remote_id is null and q.ticket is null and q.dispatched_at is null and q.video_container_id is null
 and (cardinality(q.media_paths)<>1 or exists(select 1 from unnest(q.media_paths) x(path) where not exists(select 1 from public.product_images i where i.product_id=target and i.url=x.path and i.alt like 'Visual AI: Lookbook · %')))
 order by q.slot,q.id for update of q skip locked
 loop
  replacement:=ootd_private.lookbook_ready_photo(target,'threads',d.id);
  if replacement is not null then
   update public.ootd_threads_queue set media_paths=array[replacement],updated_at=now()
   where id=d.id and state='queued' and ticket is null and remote_id is null and dispatched_at is null;
   if found then threads_count:=threads_count+1;end if;
  end if;
 end loop;
 return jsonb_build_object('meta',meta_count,'threads',threads_count);
end $$;
revoke all on function ootd_private.lookbook_reconcile_drafts(uuid) from public,anon,authenticated;
grant execute on function ootd_private.lookbook_reconcile_drafts(uuid) to service_role;

-- Existing rendition worker is the handover point; replacement is after durable JPEG receipt.
create or replace function ootd_private.lookbook_rendition_ready()
returns trigger language plpgsql security invoker set search_path='' as $$
declare target uuid;
begin
 if new.source_bucket='fashion-images' and new.source_path~'^[a-f0-9-]{36}/[a-f0-9-]{36}-1080[.]webp$' then
  select i.product_id into target from public.product_images i where i.url=new.source_path and i.alt like 'Visual AI: Lookbook · %';
  if target is not null then
   begin perform ootd_private.lookbook_reconcile_drafts(target);exception when others then raise warning 'Lookbook draft reconciliation deferred: %',sqlstate;end;
  end if;
 end if;
 return new;
end $$;
revoke all on function ootd_private.lookbook_rendition_ready() from public,anon,authenticated;
grant execute on function ootd_private.lookbook_rendition_ready() to service_role;
drop trigger if exists ootd_lookbook_rendition_ready on public.ootd_social_media_jobs;
create trigger ootd_lookbook_rendition_ready after update of state on public.ootd_social_media_jobs for each row
when (new.state='ready' and old.state is distinct from new.state and new.purpose='feed')
execute function ootd_private.lookbook_rendition_ready();
