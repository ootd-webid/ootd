alter table public.products add column if not exists first_published_at timestamptz;
update public.products set first_published_at=created_at where first_published_at is null and status in ('active','soldout');
create or replace function public.ootd_track_first_publication() returns trigger language plpgsql security invoker set search_path = '' as $$
begin
 if TG_OP='UPDATE' then
  if OLD.first_published_at is not null then NEW.first_published_at:=OLD.first_published_at;
  elsif NEW.status in ('active','soldout') then NEW.first_published_at:=now();
  else NEW.first_published_at:=null; end if;
 else
  if NEW.status in ('active','soldout') then NEW.first_published_at:=now(); else NEW.first_published_at:=null; end if;
 end if;
 return NEW;
end; $$;
drop trigger if exists ootd_first_publication on public.products;
create trigger ootd_first_publication before insert or update on public.products for each row execute function public.ootd_track_first_publication();
revoke execute on function public.ootd_track_first_publication() from public,anon,authenticated;
comment on column public.products.first_published_at is 'First public publication; for legacy active/soldout products approximated by created_at.';
