begin;
do $$
declare p uuid;v timestamptz;j uuid:=gen_random_uuid();src uuid;ids uuid[];ts timestamptz:=now()-interval '1 hour';
begin
 select pr.id,pr.updated_at into p,v from public.products pr where pr.status='active' and pr.deleted_at is null and exists(select 1 from public.product_images i where i.product_id=pr.id) limit 1;
 if p is null then raise exception 'fixture missing';end if;
 update public.products set first_published_at=now() where id=p returning updated_at into v;
 if ootd_private.cover_recovery_candidate(ts) is distinct from p then raise exception 'new product not eligible';end if;
 select array_agg(id order by position,id) into ids from public.product_images where product_id=p;src:=ids[1];
 insert into public.ootd_cover_jobs(id,product_id,product_version,original_ids,source_id,state,automatic,recovery_policy,error_code,updated_at)
 values(j,p,v,ids,src,'failed',true,2,'fidelity_or_focus_not_confirmed',now()-interval '16 minutes');
 if ootd_private.cover_recovery_candidate(ts) is distinct from p then raise exception 'review retry not eligible';end if;
 update public.ootd_cover_jobs set updated_at=now() where id=j;
 if ootd_private.cover_recovery_candidate(ts)=p then raise exception 'retry cooldown bypass';end if;
 update public.ootd_cover_jobs set updated_at=now()-interval '16 minutes',error_code='source_incomplete' where id=j;
 if ootd_private.cover_recovery_candidate(ts)=p then raise exception 'missing source not blocked';end if;
 update public.ootd_cover_jobs set state='published' where id=j;
 if ootd_private.cover_recovery_candidate(ts)=p then raise exception 'restored original not protected';end if;
 if has_function_privilege('authenticated','ootd_private.cover_recovery_candidate(timestamptz)','execute') then raise exception 'private function exposed';end if;
end $$;
rollback;
