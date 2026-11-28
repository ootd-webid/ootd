alter table public.products add column reviews jsonb not null default '[]' check(jsonb_typeof(reviews)='array' and jsonb_array_length(reviews)<=30), add column video_path text;
create table public.catalog_activity(product_id uuid not null references public.products on delete cascade, asset_id uuid, action text not null, actor_id uuid, actor_email text, created_at timestamptz not null default now());
create index catalog_activity_product_idx on public.catalog_activity(product_id,created_at desc);
alter table public.catalog_activity enable row level security;
grant select on public.catalog_activity to authenticated;
create policy catalog_activity_admin on public.catalog_activity for select to authenticated using (((select auth.jwt())->'app_metadata'->>'role')='admin' and ((select auth.jwt())->>'aal')='aal2');
create function public.record_catalog_activity() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_table_name='product_images' then
 insert into public.catalog_activity(product_id,asset_id,action,actor_id,actor_email) values(new.product_id,new.id,'photo',auth.uid(),auth.jwt()->>'email');
 elsif tg_op='INSERT' then
 insert into public.catalog_activity(product_id,action,actor_id,actor_email) values(new.id,'create',auth.uid(),auth.jwt()->>'email');
 elsif new.video_path is distinct from old.video_path and new.video_path is not null then
 insert into public.catalog_activity(product_id,action,actor_id,actor_email) values(new.id,'video',auth.uid(),auth.jwt()->>'email');
 end if;
 return new;
end $$;
revoke all on function public.record_catalog_activity() from public,anon,authenticated;
create trigger product_activity after insert or update of video_path on public.products for each row execute function public.record_catalog_activity();
create trigger photo_activity after insert on public.product_images for each row execute function public.record_catalog_activity();
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('product-videos','product-videos',false,26214400,array['video/mp4','video/webm']);
create policy product_video_admin on storage.objects for all to authenticated using(bucket_id='product-videos' and ((select auth.jwt())->'app_metadata'->>'role')='admin' and ((select auth.jwt())->>'aal')='aal2') with check(bucket_id='product-videos' and ((select auth.jwt())->'app_metadata'->>'role')='admin' and ((select auth.jwt())->>'aal')='aal2');
create policy product_video_view on storage.objects for select to anon,authenticated using(bucket_id='product-videos' and exists(select 1 from public.products p where p.video_path=name and p.status in ('active','soldout') and p.deleted_at is null));
