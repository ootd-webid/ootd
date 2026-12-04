begin;
do $$
declare p uuid; cat uuid:=gen_random_uuid();
begin
 select id into p from public.products where status='active' and deleted_at is null limit 1;
 if p is null then raise exception 'fixture missing';end if;
 insert into public.categories(id,slug) values(cat,'hijab') on conflict do nothing;
 select id into cat from public.categories where slug='hijab' limit 1;
 update public.products set category_id=cat where id=p;
 if ootd_private.seasonal_product_intro(p,'2027-02-15') not like '%hijab%Lebaran%' then raise exception 'seasonal caption missing';end if;
 if ootd_private.seasonal_product_intro(p,'2027-03-12') is not null then raise exception 'expired seasonal caption used';end if;
 if position('x.automatic and x.state=''failed''' in pg_get_functiondef('public.ootd_cover_tick()'::regprocedure))=0 or position('15 minutes' in pg_get_functiondef('public.ootd_cover_tick()'::regprocedure))=0 then raise exception 'bounded cover retry missing';end if;
end $$;
rollback;
