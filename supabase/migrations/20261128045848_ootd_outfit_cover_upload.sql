drop function public.save_outfit_editor(uuid,text,text,public.content_status,uuid,jsonb);
create function public.save_outfit_editor(set_id uuid,set_title text,set_description text,set_status public.content_status,image_id uuid,items jsonb,custom_cover uuid) returns uuid
language plpgsql security invoker set search_path='' as $$
declare saved uuid; selected uuid[];
begin
 if ((select auth.jwt())->'app_metadata'->>'role') is distinct from 'admin' or ((select auth.jwt())->>'aal') is distinct from 'aal2' then raise insufficient_privilege; end if;
 if jsonb_typeof(items) is distinct from 'array' or jsonb_array_length(items) not between 2 and 50 or length(trim(set_title)) not between 1 and 150 or set_status not in ('draft','active','hidden') then raise exception 'Invalid outfit'; end if;
 select array_agg((i->>'product_id')::uuid) into selected from jsonb_array_elements(items) i;
 if (select count(*) from public.products p join public.categories c on c.id=p.category_id where p.id=any(selected) and p.deleted_at is null and (set_status<>'active' or (p.status in ('active','soldout') and c.is_visible)))<>cardinality(selected) then raise exception 'Invalid selection'; end if;
 if custom_cover is null and not exists(select from public.product_images pi where pi.id=image_id and pi.product_id=any(selected)) then raise exception 'Invalid cover'; end if;
 if set_id is null then
 insert into public.outfit_sets(title,slug,description,status,cover_url) values(trim(set_title),coalesce(nullif(trim(both '-' from regexp_replace(lower(set_title),'[^a-z0-9]+','-','g')),''),'outfit')||'-'||gen_random_uuid(),set_description,set_status,coalesce('/sampul/'||custom_cover,'/foto/'||image_id)) returning id into saved;
 else
 update public.outfit_sets s set title=trim(set_title),description=set_description,status=set_status,cover_url=coalesce('/sampul/'||custom_cover,'/foto/'||image_id) where s.id=save_outfit_editor.set_id returning id into strict saved;
 delete from public.outfit_set_items i where i.set_id=saved;
 end if;
 insert into public.outfit_set_items(set_id,product_id,position,hotspot_x,hotspot_y)
 select saved,(v->>'product_id')::uuid,n-1,(v->>'x')::numeric,(v->>'y')::numeric from jsonb_array_elements(items) with ordinality as e(v,n);
 return saved;
end $$;
revoke all on function public.save_outfit_editor(uuid,text,text,public.content_status,uuid,jsonb,uuid) from public,anon;
grant execute on function public.save_outfit_editor(uuid,text,text,public.content_status,uuid,jsonb,uuid) to authenticated;

