-- Review and apply as a tracked migration only after staging validation.
begin;
create schema if not exists ootd_private;
revoke all on schema ootd_private from public,anon,authenticated;
grant usage on schema ootd_private to authenticated,service_role;
create table ootd_private.owner_account(id uuid primary key);
alter table ootd_private.owner_account enable row level security;
insert into ootd_private.owner_account select id from auth.users where lower(email)='ootd.web.id@gmail.com' and raw_app_meta_data->>'role'='admin';
do $$ begin if (select count(*) from ootd_private.owner_account)<>1 then raise exception 'Owner bootstrap mismatch'; end if; end $$;
create function ootd_private.member() returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and coalesce(auth.jwt()->'app_metadata'->>'role','')='admin' and exists(
 select 1 from auth.users u join auth.sessions s on s.user_id=u.id
 where u.id=auth.uid() and u.raw_app_meta_data->>'role'='admin'
 and (u.banned_until is null or u.banned_until<=now())
 and s.id::text=auth.jwt()->>'session_id' and (s.not_after is null or s.not_after>now()))
$$;
create function ootd_private.is_owner() returns boolean language sql stable security definer set search_path='' as $$
 select ootd_private.member() and exists(select 1 from ootd_private.owner_account where id=auth.uid())
$$;
create function ootd_private.can_edit(target uuid) returns boolean language sql stable security definer set search_path='' as $$
 select ootd_private.member() and (ootd_private.is_owner() or exists(select 1 from public.catalog_activity where product_id=target and action='create' and actor_id=auth.uid()))
$$;
create function ootd_private.can_edit_path(path text) returns boolean language sql stable security invoker set search_path='' as $$
 select case when split_part(path,'/',1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then ootd_private.can_edit(split_part(path,'/',1)::uuid) else ootd_private.is_owner() end
$$;
revoke all on all functions in schema ootd_private from public,anon;
grant execute on function ootd_private.member(),ootd_private.is_owner(),ootd_private.can_edit(uuid),ootd_private.can_edit_path(text) to authenticated;
create function public.ootd_studio_access() returns boolean language sql stable security invoker set search_path='' as $$ select ootd_private.member() $$;
create function public.ootd_team_owner() returns boolean language sql stable security invoker set search_path='' as $$ select ootd_private.is_owner() and coalesce(auth.jwt()->>'aal','')='aal2' $$;
create function public.ootd_can_edit_product(target uuid) returns boolean language sql stable security invoker set search_path='' as $$ select ootd_private.can_edit(target) and (coalesce(auth.jwt()->>'aal','')='aal2' or not public.ootd_totp_required()) $$;
revoke all on function public.ootd_studio_access(),public.ootd_team_owner(),public.ootd_can_edit_product(uuid) from public,anon;
grant execute on function public.ootd_studio_access(),public.ootd_team_owner(),public.ootd_can_edit_product(uuid) to authenticated;
-- No client may directly revoke sessions; service endpoint checks the owner and MFA first.
create function ootd_private.revoke_member_sessions(target uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 if exists(select 1 from ootd_private.owner_account where id=target) then raise insufficient_privilege; end if;
 if not exists(select 1 from auth.users where id=target and raw_app_meta_data->>'role' in ('admin','disabled_admin')) then raise insufficient_privilege; end if;
 update auth.refresh_tokens set revoked=true where user_id=target::text;
 delete from auth.sessions where user_id=target;
end $$;
revoke all on function ootd_private.revoke_member_sessions(uuid) from public,anon,authenticated;
grant execute on function ootd_private.revoke_member_sessions(uuid) to service_role;
create function public.ootd_revoke_member_sessions(target uuid) returns void language sql security invoker set search_path='' as $$ select ootd_private.revoke_member_sessions(target) $$;
revoke all on function public.ootd_revoke_member_sessions(uuid) from public,anon,authenticated;
grant execute on function public.ootd_revoke_member_sessions(uuid) to service_role;
-- Preserve history when the scheduled trash cleanup permanently removes a product.
alter table public.catalog_activity add column product_name text, add column product_ref uuid;
update public.catalog_activity a set product_name=p.name,product_ref=a.product_id from public.products p where p.id=a.product_id;
alter table public.catalog_activity alter column product_ref set not null,alter column product_id drop not null;
alter table public.catalog_activity drop constraint catalog_activity_product_id_fkey;
alter table public.catalog_activity add constraint catalog_activity_product_id_fkey foreign key(product_id) references public.products(id) on delete set null;
create function ootd_private.snapshot_product_name() returns trigger language plpgsql security definer set search_path='' as $$
begin
 new.product_ref:=new.product_id;
 select name into new.product_name from public.products where id=new.product_id;
 return new;
end $$;
revoke all on function ootd_private.snapshot_product_name() from public,anon,authenticated;
create trigger activity_product_name before insert on public.catalog_activity for each row execute function ootd_private.snapshot_product_name();
revoke all on public.catalog_activity from public,anon,authenticated;
grant select on public.catalog_activity to authenticated;
grant insert on public.catalog_activity to service_role;
alter table public.catalog_activity alter column actor_id set default auth.uid();
alter table public.catalog_activity alter column actor_email set default (auth.jwt()->>'email');
grant insert(product_id,action) on public.catalog_activity to authenticated;
create policy catalog_activity_copy_insert on public.catalog_activity for insert to authenticated
with check (
 action in ('copy_link','copy_caption','copy_caption_link','copy_public_link')
 and actor_id=(select auth.uid())
 and actor_email=(select auth.jwt()->>'email')
 and ((select auth.jwt())->'app_metadata'->>'role')='admin'
 and (((select auth.jwt())->>'aal')='aal2' or not (select public.ootd_totp_required()))
 and exists(select 1 from public.products p where p.id=catalog_activity.product_id and p.deleted_at is null)
 and (select ootd_private.member())
);
create function public.ootd_record_copy(target_product uuid,copy_action text) returns void
language sql security invoker set search_path='' as $$
 insert into public.catalog_activity(product_id,action) values(target_product,copy_action);
$$;
revoke all on function public.ootd_record_copy(uuid,text) from public,anon;
grant execute on function public.ootd_record_copy(uuid,text) to authenticated;
create or replace function public.record_catalog_activity() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if tg_table_name='product_images' then
  if tg_op='DELETE' then
   if exists(select 1 from public.products where id=old.product_id) then insert into public.catalog_activity(product_id,asset_id,action,actor_id,actor_email) values(old.product_id,old.id,'photo_delete',auth.uid(),auth.jwt()->>'email'); end if;
   return old;
  elsif tg_op='INSERT' or new is distinct from old then
   insert into public.catalog_activity(product_id,asset_id,action,actor_id,actor_email) values(new.product_id,new.id,case when tg_op='INSERT' then 'photo' else 'photo_edit' end,auth.uid(),auth.jwt()->>'email');
  end if;
 elsif tg_op='DELETE' then
  insert into public.catalog_activity(product_id,action,actor_id,actor_email) values(old.id,'delete',auth.uid(),auth.jwt()->>'email');return old;
 elsif tg_op='INSERT' then
  insert into public.catalog_activity(product_id,action,actor_id,actor_email) values(new.id,'create',auth.uid(),auth.jwt()->>'email');
  if new.status='active' then
   insert into public.catalog_activity(product_id,action,actor_id,actor_email) values(new.id,'publish',auth.uid(),auth.jwt()->>'email');
  end if;
 else
  if new.video_path is distinct from old.video_path and new.video_path is not null then
   insert into public.catalog_activity(product_id,action,actor_id,actor_email) values(new.id,'video',auth.uid(),auth.jwt()->>'email');
  end if;
  if new.deleted_at is distinct from old.deleted_at then
   insert into public.catalog_activity(product_id,action,actor_id,actor_email) values(new.id,case when new.deleted_at is null then 'restore' else 'archive' end,auth.uid(),auth.jwt()->>'email');
  elsif new.status is distinct from old.status then
   insert into public.catalog_activity(product_id,action,actor_id,actor_email) values(new.id,case when new.status='active' then 'publish' when new.status='hidden' then 'hide' else 'edit' end,auth.uid(),auth.jwt()->>'email');
  elsif (to_jsonb(new)-'updated_at'-'video_path') is distinct from (to_jsonb(old)-'updated_at'-'video_path') then
   insert into public.catalog_activity(product_id,action,actor_id,actor_email) values(new.id,'edit',auth.uid(),auth.jwt()->>'email');
  end if;
 end if;
 return new;
end $$;
revoke all on function public.record_catalog_activity() from public,anon,authenticated;
drop trigger product_activity on public.products;
create trigger product_activity after insert or update on public.products for each row execute function public.record_catalog_activity();
create trigger product_activity_delete before delete on public.products for each row execute function public.record_catalog_activity();
drop trigger photo_activity on public.product_images;
create trigger photo_activity after insert or update or delete on public.product_images for each row execute function public.record_catalog_activity();
create function public.ootd_product_permissions(targets uuid[]) returns table(product_id uuid,editable boolean,contributor text) language sql stable security invoker set search_path='' as $$
 select p.id,ootd_private.can_edit(p.id),a.actor_email from public.products p left join lateral (select ca.actor_email from public.catalog_activity ca where ca.product_id=p.id and ca.action='create' order by ca.created_at limit 1) a on true where p.id=any(targets) and cardinality(targets)<=100 and ootd_private.member() and (coalesce(auth.jwt()->>'aal','')='aal2' or not public.ootd_totp_required())
$$;
revoke all on function public.ootd_product_permissions(uuid[]) from public,anon;
grant execute on function public.ootd_product_permissions(uuid[]) to authenticated;
create index catalog_activity_actor_time_idx on public.catalog_activity(actor_id,created_at desc);

drop policy catalog_activity_admin on public.catalog_activity;
create policy catalog_activity_admin on public.catalog_activity for select to authenticated using (
 (select ootd_private.member()) and (coalesce((select auth.jwt())->>'aal','')='aal2' or not (select public.ootd_totp_required()))
 and (actor_id=(select auth.uid()) or action='create' or (select ootd_private.is_owner()))
);
-- Current role alone must not permit stale/deactivated JWTs.
do $$ declare t text; begin
 foreach t in array array['products','product_images','categories','outfit_sets','outfit_set_items','settings','clicks','visits'] loop
 execute format('create policy studio_live_membership on public.%I as restrictive for all to authenticated using (coalesce((select auth.jwt())->''app_metadata''->>''role'','''')<>''admin'' or (select ootd_private.member())) with check (coalesce((select auth.jwt())->''app_metadata''->>''role'','''')<>''admin'' or (select ootd_private.member()))',t);
 end loop;
end $$;
create policy studio_product_update on public.products as restrictive for update to authenticated using(ootd_private.can_edit(id)) with check(ootd_private.can_edit(id));
create policy studio_product_delete on public.products as restrictive for delete to authenticated using(false);
-- Use the existing soft-delete workflow; only maintenance/service may hard delete.
create policy studio_photo_insert on public.product_images as restrictive for insert to authenticated with check(ootd_private.can_edit(product_id));
create policy studio_photo_update on public.product_images as restrictive for update to authenticated using(ootd_private.can_edit(product_id)) with check(ootd_private.can_edit(product_id));
create policy studio_photo_delete on public.product_images as restrictive for delete to authenticated using(ootd_private.can_edit(product_id));
do $$ declare t text; begin
 foreach t in array array['categories','outfit_sets','outfit_set_items','settings'] loop
 execute format('create policy studio_owner_insert on public.%I as restrictive for insert to authenticated with check((select ootd_private.is_owner()))',t);
 execute format('create policy studio_owner_update on public.%I as restrictive for update to authenticated using((select ootd_private.is_owner())) with check((select ootd_private.is_owner()))',t);
 execute format('create policy studio_owner_delete on public.%I as restrictive for delete to authenticated using((select ootd_private.is_owner()))',t);
 end loop;
 foreach t in array array['clicks','visits'] loop
 execute format('create policy studio_owner_metrics on public.%I as restrictive for all to authenticated using((select ootd_private.is_owner())) with check(false)',t);
 end loop;
end $$;
create policy studio_storage_live on storage.objects as restrictive for all to authenticated using(coalesce((select auth.jwt())->'app_metadata'->>'role','')<>'admin' or (select ootd_private.member())) with check(coalesce((select auth.jwt())->'app_metadata'->>'role','')<>'admin' or (select ootd_private.member()));
create policy studio_storage_insert on storage.objects as restrictive for insert to authenticated with check(bucket_id not in ('fashion-images','product-videos') or ootd_private.can_edit_path(name));
create policy studio_storage_update on storage.objects as restrictive for update to authenticated using(bucket_id not in ('fashion-images','product-videos') or ootd_private.can_edit_path(name)) with check(bucket_id not in ('fashion-images','product-videos') or ootd_private.can_edit_path(name));
create policy studio_storage_delete on storage.objects as restrictive for delete to authenticated using(bucket_id not in ('fashion-images','product-videos') or ootd_private.can_edit_path(name));
commit;
