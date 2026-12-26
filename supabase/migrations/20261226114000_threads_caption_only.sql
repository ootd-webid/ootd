alter table public.ootd_threads_queue
 add column if not exists link_reply_state text check(link_reply_state in ('preparing','published','failed','uncertain')),
 add column if not exists link_reply_id text check(link_reply_id ~ '^[0-9]{1,100}$');

create or replace function ootd_private.threads_caption_only() returns trigger
language plpgsql set search_path='' as $$
begin
 if new.state='queued' and new.product_id is not null and new.affiliate_url<>'' and new.remote_id is null then
  new.caption:=btrim(regexp_replace(replace(new.caption,new.affiliate_url,''),'#afiliasi','', 'gi'),E' \t\n\r');
  if new.caption='' then raise exception 'empty threads caption'; end if;
 end if;
 return new;
end $$;
drop trigger if exists threads_caption_only on public.ootd_threads_queue;
create trigger threads_caption_only before insert or update of caption,state on public.ootd_threads_queue
 for each row execute function ootd_private.threads_caption_only();
update public.ootd_threads_queue set caption=caption
 where state='queued' and remote_id is null and product_id is not null and affiliate_url<>'' and position(affiliate_url in caption)>0;
