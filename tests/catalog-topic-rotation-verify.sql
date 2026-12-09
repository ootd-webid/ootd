begin;
do $test$
declare p jsonb; again jsonb; future_slot timestamptz:=now()+interval '4 days'; i integer; eligible integer;
begin
 select count(*) into eligible from public.categories c where c.is_visible and c.slug in ('busana-muslim','dress','hijab','atasan','bawahan','outer','setelan','tas','sepatu','aksesoris') and exists(select 1 from public.products pr where pr.category_id=c.id and pr.status='active' and pr.deleted_at is null);
 for i in 1..8 loop
  p:=ootd_private.plan_content('threads',future_slot+make_interval(hours=>i),false);
  if eligible>0 and not exists(select 1 from public.categories c where c.slug=p->>'context_category' and c.is_visible and exists(select 1 from public.products pr where pr.category_id=c.id and pr.status='active' and pr.deleted_at is null)) then raise exception 'Context not from active catalog';end if;
  again:=ootd_private.plan_content('threads',future_slot+make_interval(hours=>i),false);
  if again is distinct from p then raise exception 'Context changed during retry';end if;
 end loop;
 p:=ootd_private.plan_content('instagram_reels',future_slot,true);
 if p->>'context_category' is not null then raise exception 'Commercial context must use its actual product';end if;
 if eligible>1 and (select count(distinct context_category) from public.ootd_content_plans where surface='threads' and slot>future_slot and slot<=future_slot+interval '8 hours')<2 then raise exception 'Category rotation missing';end if;
 if has_table_privilege('authenticated','public.ootd_content_plans','select') then raise exception 'Plan exposed';end if;
end $test$;
rollback;
