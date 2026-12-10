-- Service-only transaction boundary; no media or product is changed by this migration.
create table ootd_private.legacy_video_switch_journal(
 archive_key text primary key references public.ootd_drive_objects(archive_key) on delete restrict,
 product_id uuid not null references public.products(id) on delete restrict,
 old_asset uuid not null, new_asset uuid not null,
 old_object uuid not null, old_version text not null,
 new_object uuid not null, new_version text not null,
 prior_paths text[] not null, promoted_paths text[] not null,
 before_revision timestamptz not null, after_revision timestamptz not null,
 stage_snapshot text not null check(stage_snapshot~'^[a-f0-9]{64}$'),
 backup_sha text not null check(backup_sha~'^[a-f0-9]{64}$'),
 candidate_sha text not null check(candidate_sha~'^[a-f0-9]{64}$'),
 state text not null check(state in ('promoted','rolled_back')),
 created_at timestamptz not null default now(), rolled_back_at timestamptz,
 check(old_asset<>new_asset), check(archive_key='asset:'||product_id::text||':video:'||old_asset::text)
);
alter table ootd_private.legacy_video_switch_journal enable row level security;
revoke all on table ootd_private.legacy_video_switch_journal from public,anon,authenticated,service_role;
grant select,insert,update on table ootd_private.legacy_video_switch_journal to service_role;
grant insert,delete on table ootd_private.legacy_video_archive_aliases to service_role;

create or replace function public.ootd_legacy_video_switch(mode text, target_key text, expected jsonb, replacement uuid, snapshot_hash text, backup_hash text, candidate_hash text)
returns jsonb language plpgsql security invoker set search_path to '' set lock_timeout to '1500ms' as $fn$
declare
 pid uuid; old_asset uuid; old_path text; new_path text; prefix text;
 p public.products%rowtype; j jsonb; h ootd_private.legacy_video_switch_journal%rowtype;
 old_obj storage.objects%rowtype; new_obj storage.objects%rowtype;
 backup_obj storage.objects%rowtype; candidate_obj storage.objects%rowtype;
 prior text[]; after_paths text[]; after_rev timestamptz;
begin
 if mode is null or mode not in ('promote','rollback') or target_key is null or target_key!~'^asset:[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}:video:[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$'
 or replacement is null or snapshot_hash is null or snapshot_hash!~'^[a-f0-9]{64}$' or backup_hash is null or backup_hash!~'^[a-f0-9]{64}$' or candidate_hash is null or candidate_hash!~'^[a-f0-9]{64}$' then
 return jsonb_build_object('changed',false,'code','invalid_request');
 end if;
 pid:=split_part(target_key,':',2)::uuid; old_asset:=split_part(target_key,':',4)::uuid;
 if old_asset=replacement then return jsonb_build_object('changed',false,'code','invalid_replacement');end if;
 old_path:=pid::text||'/'||old_asset::text||'.mp4';
 new_path:=pid::text||'/'||replacement::text||'.mp4';
 prefix:='legacy-staging/'||old_path||'/'||snapshot_hash||'/';
 -- Short, fail-fast maintenance transaction. These locks prevent new scheduling
 -- references/leases or object metadata changes between recheck and pointer swap.
 lock table public.ootd_social_queue,public.ootd_threads_queue,public.ootd_social_publications,
 public.ootd_story_jobs,public.ootd_social_media_jobs,public.ootd_drive_queue,public.ootd_drive_objects in share row exclusive mode nowait;
 lock table storage.objects in share mode nowait;
 select * into p from public.products where id=pid for update nowait;
 if not found or p.deleted_at is not null or p.status<>'active' then return jsonb_build_object('changed',false,'code','product_changed');end if;
 select * into h from ootd_private.legacy_video_switch_journal where archive_key=target_key for update;
 if mode='promote' and found then return jsonb_build_object('changed',false,'code','journal_exists');end if;
 if mode='rollback' and (not found or h.state<>'promoted' or h.new_asset<>replacement or h.stage_snapshot<>snapshot_hash or h.backup_sha<>backup_hash or h.candidate_sha<>candidate_hash) then return jsonb_build_object('changed',false,'code','journal_changed');end if;
 select * into old_obj from storage.objects where bucket_id='product-videos' and name=old_path;
 select * into new_obj from storage.objects where bucket_id='product-videos' and name=new_path;
 select * into backup_obj from storage.objects where bucket_id='ootd-media-masters' and name=prefix||'rollback-'||backup_hash||'.mp4';
 select * into candidate_obj from storage.objects where bucket_id='ootd-media-masters' and name=prefix||'candidate-'||candidate_hash||'.mp4';
 if old_obj.id is null or new_obj.id is null or backup_obj.id is null or candidate_obj.id is null or old_obj.version is null or new_obj.version is null
 or old_obj.metadata->>'mimetype' is distinct from 'video/mp4' or new_obj.metadata->>'mimetype' is distinct from 'video/mp4'
 or backup_obj.metadata->>'mimetype' is distinct from 'video/mp4' or candidate_obj.metadata->>'mimetype' is distinct from 'video/mp4'
 or coalesce(old_obj.metadata->>'eTag','')!~'^"?[a-f0-9]{32}"?$' or coalesce(new_obj.metadata->>'eTag','')!~'^"?[a-f0-9]{32}"?$'
 or old_obj.metadata->>'eTag' is distinct from backup_obj.metadata->>'eTag' or new_obj.metadata->>'eTag' is distinct from candidate_obj.metadata->>'eTag'
 or old_obj.metadata->>'size' is distinct from backup_obj.metadata->>'size' or new_obj.metadata->>'size' is distinct from candidate_obj.metadata->>'size'
 or coalesce(new_obj.metadata->>'size','')!~'^[0-9]+$' or coalesce(old_obj.metadata->>'size','')!~'^[0-9]+$'
 then return jsonb_build_object('changed',false,'code','object_receipt_changed');end if;
 if (new_obj.metadata->>'size')::bigint not between 16 and 5242880 or (old_obj.metadata->>'size')::bigint<=5242880 then return jsonb_build_object('changed',false,'code','size_invalid');end if;
 if exists(select 1 from ootd_private.social_media_refs(true) r where r.bucket='product-videos' and r.path in (old_path,new_path))
 or exists(select 1 from public.ootd_social_queue q where q.state='draft' and q.archived_at is null and q.slot>=now() and (old_path=any(q.media_paths) or new_path=any(q.media_paths)))
 or exists(select 1 from public.ootd_threads_queue q where q.state in ('generating','queued','preparing','sending','uncertain') and (old_path=any(q.media_paths) or new_path=any(q.media_paths)))
 or exists(select 1 from public.ootd_social_media_jobs m where m.source_bucket='product-videos' and m.source_path in (old_path,new_path) and ((m.state='working' and m.lease_until>now()) or exists(select 1 from public.ootd_story_jobs s where s.source_video_path=m.output_path and s.state in ('rendering','ready','sending','submitted','uncertain','retry'))))
 or exists(select 1 from public.ootd_drive_queue q where q.product_id=pid and q.lease_until>now()) then return jsonb_build_object('changed',false,'code','retained_reference_or_lease');end if;
 if mode='promote' then
  j:=public.ootd_legacy_video_stage_candidate(target_key);
  if j is null or expected is null or j is distinct from expected then return jsonb_build_object('changed',false,'code','preflight_changed');end if;
  prior:=p.video_paths;
  if cardinality(prior) is null or (select count(*) from unnest(prior) v where v=old_path)<>1 or new_path=any(prior)
   or exists(select 1 from ootd_private.legacy_video_archive_aliases a where a.product_id=pid and (a.web_asset_id in(old_asset,replacement) or a.original_asset_id in(old_asset,replacement)))
   or exists(select 1 from public.ootd_drive_objects d where d.archive_key='asset:'||pid::text||':video:'||replacement::text)
   or exists(select 1 from storage.objects m where m.bucket_id='ootd-media-masters' and m.name in(pid::text||'/'||old_asset::text||'-video-master',pid::text||'/'||replacement::text||'-video-master'))
  then return jsonb_build_object('changed',false,'code','identity_conflict');end if;
  after_paths:=array_replace(prior,old_path,new_path);
  insert into ootd_private.legacy_video_archive_aliases(product_id,web_asset_id,original_asset_id,archive_key) values(pid,replacement,old_asset,target_key);
  update public.products set video_paths=after_paths where id=pid and updated_at=p.updated_at returning updated_at into after_rev;
  if not found then raise exception 'legacy_switch_conflict';end if;
  insert into ootd_private.legacy_video_switch_journal(archive_key,product_id,old_asset,new_asset,old_object,old_version,new_object,new_version,prior_paths,promoted_paths,before_revision,after_revision,stage_snapshot,backup_sha,candidate_sha,state)
  values(target_key,pid,old_asset,replacement,old_obj.id,old_obj.version,new_obj.id,new_obj.version,prior,after_paths,p.updated_at,after_rev,snapshot_hash,backup_hash,candidate_hash,'promoted');
 else
  if p.updated_at is distinct from h.after_revision or p.video_paths is distinct from h.promoted_paths
   or old_obj.id is distinct from h.old_object or old_obj.version is distinct from h.old_version
   or new_obj.id is distinct from h.new_object or new_obj.version is distinct from h.new_version
   or not exists(select 1 from ootd_private.legacy_video_archive_aliases a where a.product_id=pid and a.web_asset_id=replacement and a.original_asset_id=old_asset and a.archive_key=target_key)
  then return jsonb_build_object('changed',false,'code','rollback_conflict');end if;
  update public.products set video_paths=h.prior_paths where id=pid and updated_at=h.after_revision returning updated_at into after_rev;
  if not found then raise exception 'legacy_rollback_conflict';end if;
  delete from ootd_private.legacy_video_archive_aliases a where a.product_id=pid and a.web_asset_id=replacement and a.archive_key=target_key;
  if not found then raise exception 'legacy_alias_conflict';end if;
  update ootd_private.legacy_video_switch_journal set state='rolled_back',rolled_back_at=now() where archive_key=target_key;
 end if;
 return jsonb_build_object('changed',true,'mode',mode);
end
$fn$;
revoke all on function public.ootd_legacy_video_switch(text,text,jsonb,uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.ootd_legacy_video_switch(text,text,jsonb,uuid,text,text,text) to service_role;
