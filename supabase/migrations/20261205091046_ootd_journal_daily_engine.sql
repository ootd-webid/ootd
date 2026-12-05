create table public.ootd_journal_settings(id boolean primary key default true check(id),enabled boolean not null default false,auto_publish boolean not null default false,publish_time time not null default '07:00',revision bigint not null default 0);
insert into public.ootd_journal_settings(id) values(true);
create table public.ootd_journal_jobs(day date primary key,slot timestamptz not null,state text not null default 'generating' check(state in ('generating','ready','published','failed','cancelled')),attempts integer not null default 0 check(attempts between 0 and 2),ticket uuid unique,dispatched_at timestamptz,claimed_at timestamptz,article_id uuid unique references public.ootd_journal_articles(id),article_revision bigint,provider text check(provider in ('openai','gemini')),error_code text);
alter table public.ootd_journal_settings enable row level security;
alter table public.ootd_journal_jobs enable row level security;
revoke all on public.ootd_journal_settings,public.ootd_journal_jobs from public,anon,authenticated;
grant select,update on public.ootd_journal_settings to authenticated;
grant select on public.ootd_journal_jobs to authenticated;
grant select,update on public.ootd_journal_settings to service_role;
grant select,insert,update on public.ootd_journal_jobs to service_role;
grant select,insert,update on public.ootd_journal_articles to service_role;
create policy journal_settings_read on public.ootd_journal_settings for select to authenticated using((select public.ootd_team_owner()));
create policy journal_settings_write on public.ootd_journal_settings for update to authenticated using((select public.ootd_team_owner())) with check((select public.ootd_team_owner()));
create policy journal_jobs_read on public.ootd_journal_jobs for select to authenticated using((select public.ootd_team_owner()));
create function ootd_private.journal_settings_stamp() returns trigger language plpgsql set search_path='' as $$begin new.revision:=old.revision+1;return new;end$$;
create trigger journal_settings_stamp before update on public.ootd_journal_settings for each row execute function ootd_private.journal_settings_stamp();
revoke all on function ootd_private.journal_settings_stamp() from public,anon,authenticated;
create function public.ootd_journal_tick() returns void language plpgsql security definer set search_path='' as $$
declare cfg public.ootd_journal_settings%rowtype; j public.ootd_journal_jobs%rowtype; today date:=(now() at time zone 'Asia/Jakarta')::date; d date; t uuid;
begin
 if not pg_try_advisory_xact_lock(704481124::bigint) then return;end if;
 select * into cfg from public.ootd_journal_settings where id;
 if not cfg.enabled then return;end if;
 update public.ootd_journal_jobs set state='failed',error_code='generation_expired' where state='generating' and (slot<=now() or (attempts>=2 and dispatched_at<now()-interval '10 minutes'));
 update public.ootd_journal_jobs set state='cancelled',error_code='publication_window_expired' where state='ready' and slot<now()-interval '1 hour';
 if cfg.auto_publish then
  for j in select * from public.ootd_journal_jobs where state='ready' and slot<=now() and slot>now()-interval '1 hour' for update skip locked loop
   update public.ootd_journal_articles set status='published' where id=j.article_id and revision=j.article_revision and status='draft' and cardinality(product_ids)>0 and exists(select 1 from public.products p join public.categories c on c.id=p.category_id where p.id=any(product_ids) and p.status='active' and p.deleted_at is null and c.is_visible);
   if found then update public.ootd_journal_jobs set state='published',error_code=null where day=j.day;else update public.ootd_journal_jobs set state='cancelled',error_code='draft_changed_or_products_unavailable' where day=j.day;end if;
  end loop;
 end if;
 for d in select generate_series(today,today+2,interval '1 day')::date loop
  if (d+cfg.publish_time) at time zone 'Asia/Jakarta'>now()+interval '10 minutes' then insert into public.ootd_journal_jobs(day,slot) values(d,(d+cfg.publish_time) at time zone 'Asia/Jakarta') on conflict(day) do nothing;end if;
 end loop;
 select * into j from public.ootd_journal_jobs where state='generating' and slot>now() and attempts<2 and (dispatched_at is null or dispatched_at<now()-interval '10 minutes') order by slot limit 1 for update skip locked;
 if not found then return;end if;
 t:=gen_random_uuid();update public.ootd_journal_jobs set ticket=t,claimed_at=null,dispatched_at=now(),attempts=attempts+1 where day=j.day;
 perform net.http_post(url:='https://iwpnvfoyjxhgaiegnaza.supabase.co/functions/v1/ootd-caption',headers:=jsonb_build_object('Content-Type','application/json','x-ootd-journal-ticket',t::text),body:='{}'::jsonb,timeout_milliseconds:=90000);
end $$;
create function public.ootd_journal_claim(run_ticket uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare j public.ootd_journal_jobs%rowtype; products jsonb; recent jsonb;
begin
 update public.ootd_journal_jobs set claimed_at=now() where ticket=run_ticket and state='generating' and claimed_at is null and dispatched_at>now()-interval '3 minutes' and slot>now() and exists(select 1 from public.ootd_journal_settings where id and enabled) returning * into j;
 if not found then return null;end if;
 select coalesce(jsonb_agg(to_jsonb(p)),'[]') into products from (select p.id,p.name,left(p.note,1600) as note,c.name as category from public.products p join public.categories c on c.id=p.category_id where p.status='active' and p.deleted_at is null and c.is_visible order by (select count(*) from public.ootd_journal_articles a where p.id=any(a.product_ids) and a.created_at>now()-interval '30 days'),p.id limit 20)p;
 select coalesce(jsonb_agg(to_jsonb(a)),'[]') into recent from (select title,excerpt,product_ids from public.ootd_journal_articles order by created_at desc limit 20)a;
 return jsonb_build_object('slot',j.slot,'products',products,'recent',recent);
end $$;
create function public.ootd_journal_finish(run_ticket uuid,output jsonb,ai_provider text,reason text) returns boolean language plpgsql security definer set search_path='' as $$
declare j public.ootd_journal_jobs%rowtype; ids uuid[]; aid uuid; rev bigint;
begin
 perform pg_advisory_xact_lock(704481124::bigint);
 select * into j from public.ootd_journal_jobs where ticket=run_ticket and state='generating' and claimed_at is not null for update;
 if not found then return false;end if;
 if output is null then update public.ootd_journal_jobs set state=case when attempts>=2 then 'failed' else 'generating' end,error_code=coalesce(reason,'generation_failed') where day=j.day;return true;end if;
 if ai_provider not in ('openai','gemini') or j.slot<=now() or not exists(select 1 from public.ootd_journal_settings where id and enabled) then return false;end if;
 if jsonb_typeof(output->'product_ids')<>'array' then return false;end if;
 select array_agg(v::uuid) into ids from jsonb_array_elements_text(output->'product_ids') v;
 if coalesce(cardinality(ids),0) not between 1 and 5 or exists(select 1 from unnest(ids) x where not exists(select 1 from public.products p join public.categories c on c.id=p.category_id where p.id=x and p.status='active' and p.deleted_at is null and c.is_visible)) or length(output->>'body') not between 1200 and 10000 or length(output->>'excerpt') not between 20 and 320 or exists(select 1 from public.ootd_journal_articles a where lower(a.title)=lower(output->>'title') or a.slug=output->>'slug') then return false;end if;
 insert into public.ootd_journal_articles(slug,title,excerpt,body,topic,product_ids,status) values(output->>'slug',output->>'title',output->>'excerpt',output->>'body',output->>'topic',ids,'draft') returning id,revision into aid,rev;
 update public.ootd_journal_jobs set state='ready',article_id=aid,article_revision=rev,provider=ai_provider,error_code=null,ticket=null where day=j.day;
 return true;
end $$;
revoke all on function public.ootd_journal_tick(),public.ootd_journal_claim(uuid),public.ootd_journal_finish(uuid,jsonb,text,text) from public,anon,authenticated,service_role;
grant execute on function public.ootd_journal_claim(uuid),public.ootd_journal_finish(uuid,jsonb,text,text) to service_role;
select cron.schedule('ootd-journal','* * * * *','select public.ootd_journal_tick()');
;
