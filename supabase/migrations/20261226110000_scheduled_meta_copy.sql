alter table public.ootd_social_queue add column if not exists meta_copy jsonb;
do $$
declare src text;
begin
 select pg_get_functiondef(oid) into strict src from pg_proc where pronamespace='public'::regnamespace and proname='ootd_social_publish_claim';
 if position('''meta_copy''' in src)=0 then
 if position('''editorial'',q.editorial' in src)=0 then raise exception 'claim changed'; end if;
 execute replace(src,'''editorial'',q.editorial','''editorial'',q.editorial,''meta_copy'',case when q.meta_copy->>''revision''=q.revision::text then q.meta_copy end');
 end if;
end $$;