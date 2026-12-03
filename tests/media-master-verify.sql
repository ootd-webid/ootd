begin;
do $$ begin if not exists(select 1 from storage.buckets where id='ootd-media-masters' and public=false and file_size_limit=26214400) then raise exception 'private master bucket invalid';end if;end $$;
set role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000001","email":"ootd.web.id@gmail.com","app_metadata":{"role":"admin"},"aal":"aal2","session_id":"10000000-0000-4000-8000-000000000001"}',true);
insert into storage.objects(id,bucket_id,name) values('50000000-0000-4000-8000-000000000001','ootd-media-masters','20000000-0000-4000-8000-000000000001/50000000-0000-4000-8000-000000000001-photo-master');
do $$ begin
 if not exists(select 1 from storage.objects where id='50000000-0000-4000-8000-000000000001') then raise exception 'Owner master inaccessible';end if;
 begin insert into storage.objects(id,bucket_id,name) values(gen_random_uuid(),'ootd-media-masters','invalid/path');raise exception 'Malformed path accepted';exception when insufficient_privilege then null;end;
end $$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000002","email":"member@example.invalid","app_metadata":{"role":"admin"},"aal":"aal2","session_id":"10000000-0000-4000-8000-000000000002"}',true);
do $$ begin
 if exists(select 1 from storage.objects where id='50000000-0000-4000-8000-000000000001') then raise exception 'Foreign master visible';end if;
 begin insert into storage.objects(id,bucket_id,name) values(gen_random_uuid(),'ootd-media-masters','20000000-0000-4000-8000-000000000001/50000000-0000-4000-8000-000000000002-video-master');raise exception 'Foreign master write accepted';exception when insufficient_privilege then null;end;
end $$;
reset role;
set role anon;
do $$ begin if exists(select 1 from storage.objects where id='50000000-0000-4000-8000-000000000001') then raise exception 'Anonymous master exposed';end if;exception when insufficient_privilege then null;end $$;
reset role;
rollback;
