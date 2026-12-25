-- P2: owner-only target configuration and aggregate visibility. No publication writes.
create table public.ootd_funnel_targets(
 channel text primary key check(channel in ('facebook','instagram','threads','journal')),
 tofu integer not null check(tofu between 0 and 90),
 mofu integer not null check(mofu between 10 and 100),
 bofu integer not null check(bofu between 0 and 90),
 revision bigint not null default 1 check(revision>0),
 updated_at timestamptz not null default now(),
 check(tofu+mofu+bofu=100),
 check(channel<>'journal' or bofu=0)
);
insert into public.ootd_funnel_targets(channel,tofu,mofu,bofu) values
 ('facebook',25,40,35),('instagram',40,35,25),('threads',50,30,20),('journal',60,40,0);
alter table public.ootd_funnel_targets enable row level security;
revoke all on public.ootd_funnel_targets from public,anon,authenticated,service_role;
grant select on public.ootd_funnel_targets to service_role;

-- Settings affect only newly assigned slots. Existing plans keep their immutable intent.
create function public.ootd_funnel_target_save(channel_value text,tofu_value integer,mofu_value integer,bofu_value integer,expected_revision bigint)
returns jsonb language plpgsql security definer set search_path='' as $save$
declare saved public.ootd_funnel_targets%rowtype;
begin
 if auth.uid() is null or public.ootd_team_owner() is distinct from true then raise exception 'owner_required' using errcode='42501';end if;
 if channel_value is null or channel_value not in ('facebook','instagram','threads','journal') or tofu_value is null or mofu_value is null or bofu_value is null or expected_revision is null or expected_revision<1 or tofu_value not between 0 and 90 or mofu_value not between 10 and 100 or bofu_value not between 0 and 90 or tofu_value+mofu_value+bofu_value<>100 or (channel_value='journal' and bofu_value<>0) then raise exception 'invalid_funnel_target' using errcode='22023';end if;
 perform pg_advisory_xact_lock(704481145::integer,case channel_value when 'threads' then 1 when 'facebook' then 2 when 'instagram' then 3 else 4 end);
 update public.ootd_funnel_targets f set tofu=tofu_value,mofu=mofu_value,bofu=bofu_value,revision=f.revision+1,updated_at=now() where f.channel=channel_value and f.revision=expected_revision returning * into saved;
 if not found then raise exception 'target_revision_conflict' using errcode='40001';end if;
 return to_jsonb(saved);
end $save$;
revoke all on function public.ootd_funnel_target_save(text,integer,integer,integer,bigint) from public,anon,authenticated,service_role;
grant execute on function public.ootd_funnel_target_save(text,integer,integer,integer,bigint) to authenticated;

create function public.ootd_funnel_report(start_on date,end_on date)
returns jsonb language plpgsql stable security definer set search_path='' as $report$
declare targets jsonb; stages jsonb; upcoming jsonb; refresh jsonb; today date:=(now() at time zone 'Asia/Jakarta')::date;
begin
 if auth.uid() is null or public.ootd_team_owner() is distinct from true then raise exception 'owner_required' using errcode='42501';end if;
 if start_on is null or end_on is null or start_on>end_on or end_on-start_on>89 or start_on<today-365 or end_on>today then raise exception 'invalid_range' using errcode='22023';end if;
 select jsonb_agg(to_jsonb(f) order by f.channel) into targets from public.ootd_funnel_targets f;
 -- A plan is not proof of the final caption. Count only matching slot receipts,
 -- never imply attribution of engagement, sales or actual stage of legacy copy.
 with matched as (
  select split_part(p.surface,'_',1) channel,p.funnel_stage,p.slot,
   case when p.surface='threads' then exists(select 1 from public.ootd_threads_queue t where t.slot=p.slot and t.source='auto' and (t.product_id is not null)=p.commercial and t.state='published' and t.remote_id is not null)
   when p.surface='journal' then exists(select 1 from public.ootd_journal_jobs j join public.ootd_journal_articles a on a.id=j.article_id where j.slot=p.slot and a.status='published' and a.published_at is not null)
   else exists(select 1 from public.ootd_social_queue q join public.ootd_social_publications r on r.queue_id=q.id and r.draft_revision=q.revision where q.slot=p.slot and (case when q.editorial then split_part(q.platform,'_',1)||'_editorial' else q.platform end)=p.surface and (not q.editorial)=p.commercial and r.state='published' and r.remote_id is not null)
   end as receipt
  from public.ootd_content_plans p where p.slot>=start_on::timestamp at time zone 'Asia/Jakarta' and p.slot<(end_on+1)::timestamp at time zone 'Asia/Jakarta'
 ), grouped as (
 select channel,funnel_stage as stage,count(*) as planned,count(*) filter(where receipt) as confirmed_slots,count(*) filter(where slot>now()) as future_slots from matched group by 1,2
 )
 select coalesce(jsonb_agg(to_jsonb(g) order by g.channel,g.stage),'[]'::jsonb) into stages from grouped g;
 select coalesce(jsonb_agg(to_jsonb(g) order by g.channel,g.stage),'[]'::jsonb) into upcoming from (
 select split_part(p.surface,'_',1) channel,p.funnel_stage stage,count(*) planned from public.ootd_content_plans p where p.slot>now() and p.slot<=now()+interval '72 hours' group by 1,2
 ) g;
 select coalesce(jsonb_agg(to_jsonb(g) order by g.kind,g.state,g.media_state),'[]'::jsonb) into refresh from (
 select j.kind,j.state,j.media_state,count(*) total from public.ootd_draft_refresh_jobs j where j.slot>=start_on::timestamp at time zone 'Asia/Jakarta' and j.slot<(end_on+1)::timestamp at time zone 'Asia/Jakarta' group by 1,2,3
 ) g;
 return jsonb_build_object('as_of',now(),'start_on',start_on,'end_on',end_on,'targets',targets,'stages',stages,'upcoming',upcoming,'refresh',refresh);
end $report$;
revoke all on function public.ootd_funnel_report(date,date) from public,anon,authenticated,service_role;
grant execute on function public.ootd_funnel_report(date,date) to authenticated;

create or replace function ootd_private.plan_content(p_surface text,p_slot timestamptz,p_commercial boolean)
returns jsonb language plpgsql security invoker set search_path='' as $plan$
declare existing public.ootd_content_plans%rowtype; plan_channel text; chosen text; chosen_angle text; chosen_topic text; chosen_category text;
 target_tofu integer;target_mofu integer;target_bofu integer; total integer; last_two text[]; next_two text[];
begin
 if p_surface not in ('threads','facebook_editorial','instagram_editorial','journal','facebook_reels','facebook_feed','facebook_text','instagram_reels','instagram_feed') or p_slot is null or p_commercial is null then raise exception 'invalid_content_plan';end if;
 plan_channel:=split_part(p_surface,'_',1);
 perform pg_advisory_xact_lock(704481145::integer,case plan_channel when 'threads' then 1 when 'facebook' then 2 when 'instagram' then 3 else 4 end);
 select * into existing from public.ootd_content_plans where surface=p_surface and slot=p_slot;
 if found then
  if existing.commercial is distinct from p_commercial then raise exception 'content_plan_kind_changed';end if;
  return jsonb_build_object('stage',existing.funnel_stage,'angle',existing.angle,'topic',existing.topic,'context_category',existing.context_category);
 end if;
 select f.tofu,f.mofu,f.bofu into strict target_tofu,target_mofu,target_bofu from public.ootd_funnel_targets f where f.channel=plan_channel;
 select count(*) into total from public.ootd_content_plans p where split_part(p.surface,'_',1)=plan_channel and p.slot between p_slot-interval '14 days' and p_slot+interval '3 days';
 select array_agg(funnel_stage order by slot desc,surface) into last_two from (
 select funnel_stage,slot,surface from public.ootd_content_plans p where split_part(p.surface,'_',1)=plan_channel and (p.slot,p.surface)<(p_slot,p_surface) order by slot desc,surface desc limit 2
 ) last;
 select array_agg(funnel_stage order by slot,surface) into next_two from (
 select funnel_stage,slot,surface from public.ootd_content_plans p where split_part(p.surface,'_',1)=plan_channel and (p.slot,p.surface)>(p_slot,p_surface) order by slot,surface limit 2
 ) following;
 select s.stage into chosen from (values ('tofu',target_tofu),('mofu',target_mofu),('bofu',target_bofu)) s(stage,weight)
 where s.weight>0 and ((p_commercial and s.stage in ('mofu','bofu')) or (not p_commercial and s.stage in ('tofu','mofu')))
 and not (s.stage='bofu' and (coalesce(last_two=array['bofu','bofu'],false) or coalesce(next_two=array['bofu','bofu'],false) or coalesce(last_two[1]='bofu' and next_two[1]='bofu',false)))
 order by (s.weight*(total+1)::numeric/100-(select count(*) from public.ootd_content_plans p where split_part(p.surface,'_',1)=plan_channel and p.slot between p_slot-interval '14 days' and p_slot+interval '3 days' and p.funnel_stage=s.stage)) desc,s.stage limit 1;
 -- Shared evergreen bank: same angle isn't repeated just because the plan_channel changes.
 select a.angle,a.topic into chosen_angle,chosen_topic from (values
 ('tofu','warna_senada','Padu padan warna dan aksen'),('tofu','lemari_harian','Ide dari pakaian yang sudah ada'),('tofu','situasi_harian','Outfit untuk kegiatan sehari-hari'),('tofu','wear_your_values','Gaya modest yang personal'),('tofu','siluet','Proporsi dan siluet busana'),('tofu','perawatan','Merawat pakaian yang sudah dimiliki'),
 ('mofu','detail_nyata','Detail model yang patut diperhatikan'),('mofu','padu_padan','Cara memadukan dengan koleksi sendiri'),('mofu','pertimbangan','Pertimbangan memilih potongan'),('mofu','kebutuhan','Kebutuhan outfit untuk satu kegiatan'),('mofu','perbandingan','Perbandingan hanya dari fakta atau prinsip styling'),('mofu','tekstur','Warna dan tekstur sebagai pertimbangan'),
 ('bofu','pembeda','Satu pembeda produk yang diketahui'),('bofu','konteks_pakai','Satu penggunaan yang benar-benar tercatat'),('bofu','pilihan_model','Pilihan model dan detail yang tercatat'),('bofu','cek_detail','Satu alasan relevan untuk mengecek detail')
 ) a(stage,angle,topic) where a.stage=chosen
 order by (select max(p.slot) from public.ootd_content_plans p where p.angle=a.angle and p.slot between p_slot-interval '14 days' and p_slot+interval '3 days') nulls first,md5(a.angle||p_surface||p_slot::text) limit 1;
 -- Derive the topic context from the current visible, active catalog, never from
 -- freeform supplier instructions. Existing plans retain their original context.
 if not p_commercial then
  select c.slug into chosen_category from public.categories c
  where c.is_visible and c.slug in ('busana-muslim','dress','hijab','atasan','bawahan','outer','setelan','tas','sepatu','aksesoris')
   and exists(select 1 from public.products pr where pr.category_id=c.id and pr.status='active' and pr.deleted_at is null)
  order by (select max(p.slot) from public.ootd_content_plans p where p.context_category=c.slug and p.slot between p_slot-interval '14 days' and p_slot+interval '3 days') nulls first,
   md5(c.slug||chosen_angle||p_surface||p_slot::text) limit 1;
 end if;
 insert into public.ootd_content_plans(surface,slot,commercial,funnel_stage,angle,topic,context_category) values(p_surface,p_slot,p_commercial,chosen,chosen_angle,chosen_topic,chosen_category);
 return jsonb_build_object('stage',chosen,'angle',chosen_angle,'topic',chosen_topic,'context_category',chosen_category);
end $plan$;
