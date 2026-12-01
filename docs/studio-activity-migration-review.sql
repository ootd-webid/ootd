-- STAGED ONLY: generate a proper migration after validating in a non-production database.
-- This deliberately does not change any affiliate URL or public redirect.
begin;
alter table public.catalog_activity alter column actor_id set default auth.uid();
alter table public.catalog_activity alter column actor_email set default (auth.jwt()->>'email');
grant insert(product_id,action) on public.catalog_activity to authenticated;
create policy catalog_activity_copy_insert on public.catalog_activity for insert to authenticated
with check (
 action in ('copy_link','copy_caption','copy_public_link')
 and actor_id=(select auth.uid())
 and actor_email=(select auth.jwt()->>'email')
 and ((select auth.jwt())->'app_metadata'->>'role')='admin'
 and (((select auth.jwt())->>'aal')='aal2' or not (select public.ootd_totp_required()))
 and exists(select 1 from public.products p where p.id=product_id and p.deleted_at is null)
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
  insert into public.catalog_activity(product_id,asset_id,action,actor_id,actor_email) values(new.product_id,new.id,'photo',auth.uid(),auth.jwt()->>'email');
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
create index catalog_activity_actor_time_idx on public.catalog_activity(actor_id,created_at desc);
commit;
