-- Synthetic identities only. Run after studio-access-verify.sql and contributor migration.
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000001","email":"ootd.web.id@gmail.com","app_metadata":{"role":"admin"},"aal":"aal2","session_id":"10000000-0000-4000-8000-000000000001"}',false);
insert into auth.sessions values('10000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000002',null);
insert into categories(id,is_visible) values('40000000-0000-4000-8000-000000000001',true);
update products set category_id='40000000-0000-4000-8000-000000000001' where id='20000000-0000-4000-8000-000000000001';
insert into products(id,name,affiliate_url,status,category_id) values('20000000-0000-4000-8000-000000000003','Owner draft','https://s.shopee.co.id/owner-draft','draft','40000000-0000-4000-8000-000000000001');
insert into storage.objects values('30000000-0000-4000-8000-000000000003','fashion-images','20000000-0000-4000-8000-000000000003/photo.webp');
set role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000002","email":"member@example.invalid","app_metadata":{"role":"admin"},"aal":"aal2","session_id":"10000000-0000-4000-8000-000000000002"}',false);
do $$ declare inserted uuid; begin
 if not public.ootd_studio_access() or public.ootd_team_owner() then raise exception 'Contributor identity invalid';end if;
 if exists(select 1 from products where id='20000000-0000-4000-8000-000000000003') then raise exception 'Foreign draft exposed';end if;
 if exists(select 1 from storage.objects where id='30000000-0000-4000-8000-000000000003') then raise exception 'Foreign draft media exposed';end if;
 if exists(select 1 from products where id='20000000-0000-4000-8000-000000000001') then raise exception 'Foreign active product exposed';end if;
 begin
  perform public.ootd_record_copy('20000000-0000-4000-8000-000000000001','copy_caption');
  raise exception 'Foreign product copy allowed';
 exception when insufficient_privilege then null;end;
 begin
 insert into products(id,name,affiliate_url,status) values('20000000-0000-4000-8000-000000000004','Forbidden','https://s.shopee.co.id/no','active');
 raise exception 'Direct publish allowed';exception when insufficient_privilege then null;end;
 insert into products(id,name,affiliate_url,status,category_id) values('20000000-0000-4000-8000-000000000005','Member draft','https://s.shopee.co.id/own-draft','draft','40000000-0000-4000-8000-000000000001') returning id into inserted;
 if inserted is distinct from '20000000-0000-4000-8000-000000000005'::uuid then raise exception 'Draft INSERT RETURNING failed';end if;
 update products set name='Draft revised' where id='20000000-0000-4000-8000-000000000005';if not found then raise exception 'Own draft not editable';end if;
 insert into product_images(id,product_id,url) values('30000000-0000-4000-8000-000000000005','20000000-0000-4000-8000-000000000005','photo.webp');
 insert into storage.objects values('30000000-0000-4000-8000-000000000005','fashion-images','20000000-0000-4000-8000-000000000005/photo.webp');
 begin update products set status='active' where id='20000000-0000-4000-8000-000000000005';raise exception 'Draft publish allowed';exception when insufficient_privilege then null;end;
 begin update products set deleted_at=now() where id='20000000-0000-4000-8000-000000000005';raise exception 'Archive allowed';exception when insufficient_privilege then null;end;
end $$;
reset role;
set role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000001","email":"ootd.web.id@gmail.com","app_metadata":{"role":"admin"},"aal":"aal2","session_id":"10000000-0000-4000-8000-000000000001"}',false);
do $$ begin
 update products set status='active',first_published_at=now() where id='20000000-0000-4000-8000-000000000005';if not found then raise exception 'Owner cannot publish';end if;
end $$;
reset role;
set role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000002","email":"member@example.invalid","app_metadata":{"role":"admin"},"aal":"aal2","session_id":"10000000-0000-4000-8000-000000000002"}',false);
do $$ begin
 if not exists(select 1 from products where id='20000000-0000-4000-8000-000000000005') then raise exception 'Own published product missing';end if;
 perform public.ootd_record_copy('20000000-0000-4000-8000-000000000005','copy_caption');
 if public.ootd_can_edit_product('20000000-0000-4000-8000-000000000005') then raise exception 'Published own product editable';end if;
 update products set name='Blocked' where id='20000000-0000-4000-8000-000000000005';if found then raise exception 'Published product changed';end if;
 delete from product_images where id='30000000-0000-4000-8000-000000000005';if found then raise exception 'Published media removed';end if;
 delete from storage.objects where id='30000000-0000-4000-8000-000000000005';if found then raise exception 'Published storage removed';end if;
end $$;
reset role;
select 'PASS contributor draft and publication boundary' as result;
