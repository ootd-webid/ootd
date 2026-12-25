alter table public.ootd_pinterest_connection
 add column board_id text check(board_id ~ '^[0-9]{1,32}$'),
 add column board_name text check(length(board_name) between 1 and 250);

create function ootd_private.pinterest_board_session()
returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('revision',c.revision,'token',(v.decrypted_secret::jsonb)->>'token')
 from public.ootd_pinterest_connection c join vault.decrypted_secrets v on v.id=c.secret_id
 where c.id and c.state='valid' and c.expires_at>now()
$$;
create function public.ootd_pinterest_board_session()
returns jsonb language sql stable security invoker set search_path='' as $$
 select ootd_private.pinterest_board_session()
$$;
revoke all on function ootd_private.pinterest_board_session(),public.ootd_pinterest_board_session() from public,anon,authenticated;
grant execute on function ootd_private.pinterest_board_session(),public.ootd_pinterest_board_session() to service_role;

create function ootd_private.clear_pinterest_board_on_account_change()
returns trigger language plpgsql set search_path='' as $$
begin
 if new.username is distinct from old.username or new.state='disconnected' then
  new.board_id:=null;
  new.board_name:=null;
 end if;
 return new;
end $$;
create trigger clear_pinterest_board_on_account_change
before update on public.ootd_pinterest_connection for each row
execute function ootd_private.clear_pinterest_board_on_account_change();
