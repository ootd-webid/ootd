-- P1: immutable content strategy before generation; preserve existing schedule and queued copy.
-- Plan counts describe intent, not proof of actual publication.
create table public.ootd_content_plans(
 surface text not null check(surface in ('threads','facebook_editorial','instagram_editorial','journal','facebook_reels','facebook_feed','facebook_text','instagram_reels','instagram_feed')),
 slot timestamptz not null,
 commercial boolean not null,
 funnel_stage text not null check(funnel_stage in ('tofu','mofu','bofu')),
 angle text not null check(length(angle) between 1 and 80),
 topic text not null check(length(topic) between 1 and 100),
 created_at timestamptz not null default now(),
 primary key(surface,slot),
 check((commercial and funnel_stage in ('mofu','bofu')) or (not commercial and funnel_stage in ('tofu','mofu')))
);
alter table public.ootd_content_plans enable row level security;
revoke all on public.ootd_content_plans from public,anon,authenticated,service_role;
grant select,insert on public.ootd_content_plans to service_role;
create index ootd_content_plans_slot_idx on public.ootd_content_plans(slot);
create function ootd_private.plan_content(p_surface text,p_slot timestamptz,p_commercial boolean)
returns jsonb language plpgsql security invoker set search_path='' as $plan$
declare existing public.ootd_content_plans%rowtype; channel text; chosen text; chosen_angle text; chosen_topic text;
 target_tofu integer;target_mofu integer;target_bofu integer; total integer; last_two text[]; next_two text[];
begin
 if p_surface not in ('threads','facebook_editorial','instagram_editorial','journal','facebook_reels','facebook_feed','facebook_text','instagram_reels','instagram_feed') or p_slot is null or p_commercial is null then raise exception 'invalid_content_plan';end if;
 channel:=split_part(p_surface,'_',1);
 perform pg_advisory_xact_lock(704481145::integer,case channel when 'threads' then 1 when 'facebook' then 2 when 'instagram' then 3 else 4 end);
 select * into existing from public.ootd_content_plans where surface=p_surface and slot=p_slot;
 if found then
  if existing.commercial is distinct from p_commercial then raise exception 'content_plan_kind_changed';end if;
  return jsonb_build_object('stage',existing.funnel_stage,'angle',existing.angle,'topic',existing.topic);
 end if;
 select case channel when 'threads' then 50 when 'instagram' then 40 when 'facebook' then 25 else 60 end,
 case channel when 'threads' then 30 when 'instagram' then 35 when 'facebook' then 40 else 40 end into target_tofu,target_mofu;
 target_bofu:=100-target_tofu-target_mofu;
 select count(*) into total from public.ootd_content_plans p where split_part(p.surface,'_',1)=channel and p.slot between p_slot-interval '14 days' and p_slot+interval '3 days';
 select array_agg(funnel_stage order by slot desc,surface) into last_two from (
 select funnel_stage,slot,surface from public.ootd_content_plans p where split_part(p.surface,'_',1)=channel and (p.slot,p.surface)<(p_slot,p_surface) order by slot desc,surface desc limit 2
 ) last;
 select array_agg(funnel_stage order by slot,surface) into next_two from (
 select funnel_stage,slot,surface from public.ootd_content_plans p where split_part(p.surface,'_',1)=channel and (p.slot,p.surface)>(p_slot,p_surface) order by slot,surface limit 2
 ) following;
 select s.stage into chosen from (values ('tofu',target_tofu),('mofu',target_mofu),('bofu',target_bofu)) s(stage,weight)
 where s.weight>0 and ((p_commercial and s.stage in ('mofu','bofu')) or (not p_commercial and s.stage in ('tofu','mofu')))
 and not (s.stage='bofu' and (coalesce(last_two=array['bofu','bofu'],false) or coalesce(next_two=array['bofu','bofu'],false) or coalesce(last_two[1]='bofu' and next_two[1]='bofu',false)))
 order by (s.weight*(total+1)::numeric/100-(select count(*) from public.ootd_content_plans p where split_part(p.surface,'_',1)=channel and p.slot between p_slot-interval '14 days' and p_slot+interval '3 days' and p.funnel_stage=s.stage)) desc,s.stage limit 1;
 -- Shared evergreen bank: same angle isn't repeated just because the channel changes.
 select a.angle,a.topic into chosen_angle,chosen_topic from (values
 ('tofu','warna_senada','Padu padan warna dan aksen'),('tofu','lemari_harian','Ide dari pakaian yang sudah ada'),('tofu','situasi_harian','Outfit untuk kegiatan sehari-hari'),('tofu','wear_your_values','Gaya modest yang personal'),('tofu','siluet','Proporsi dan siluet busana'),('tofu','perawatan','Merawat pakaian yang sudah dimiliki'),
 ('mofu','detail_nyata','Detail model yang patut diperhatikan'),('mofu','padu_padan','Cara memadukan dengan koleksi sendiri'),('mofu','pertimbangan','Pertimbangan memilih potongan'),('mofu','kebutuhan','Kebutuhan outfit untuk satu kegiatan'),('mofu','perbandingan','Perbandingan hanya dari fakta atau prinsip styling'),('mofu','tekstur','Warna dan tekstur sebagai pertimbangan'),
 ('bofu','pembeda','Satu pembeda produk yang diketahui'),('bofu','konteks_pakai','Satu penggunaan yang benar-benar tercatat'),('bofu','pilihan_model','Pilihan model dan detail yang tercatat'),('bofu','cek_detail','Satu alasan relevan untuk mengecek detail')
 ) a(stage,angle,topic) where a.stage=chosen
 order by (select max(p.slot) from public.ootd_content_plans p where p.angle=a.angle and p.slot between p_slot-interval '14 days' and p_slot+interval '3 days') nulls first,md5(a.angle||p_surface||p_slot::text) limit 1;
 insert into public.ootd_content_plans(surface,slot,commercial,funnel_stage,angle,topic) values(p_surface,p_slot,p_commercial,chosen,chosen_angle,chosen_topic);
 return jsonb_build_object('stage',chosen,'angle',chosen_angle,'topic',chosen_topic);
end $plan$;
revoke all on function ootd_private.plan_content(text,timestamptz,boolean) from public,anon,authenticated,service_role;
grant execute on function ootd_private.plan_content(text,timestamptz,boolean) to service_role;
create function ootd_private.content_recent(p_slot timestamptz,original jsonb)
returns jsonb language sql stable security invoker set search_path='' as $recent$
 select coalesce((select jsonb_agg(left(c.caption,600) order by c.rank) from (
 select caption,rank from (
 select value as caption,ordinality*2-1 as rank from jsonb_array_elements_text(coalesce(original,'[]'::jsonb)) with ordinality
 union all
 select recent.caption,row_number() over(order by recent.slot desc)*2 from (
 select caption,slot from public.ootd_social_queue where editorial and state='draft' and archived_at is null and slot between p_slot-interval '14 days' and p_slot+interval '3 days'
 union all select caption,slot from public.ootd_threads_queue where state in ('queued','published') and slot between p_slot-interval '14 days' and p_slot+interval '3 days'
 order by slot desc limit 12
 ) recent
 ) combined where caption<>'' order by rank limit 12
 ) c),'[]'::jsonb)
$recent$;
revoke all on function ootd_private.content_recent(timestamptz,jsonb) from public,anon,authenticated,service_role;
grant execute on function ootd_private.content_recent(timestamptz,jsonb) to service_role;
CREATE OR REPLACE FUNCTION public.ootd_threads_generation_claim(run_ticket uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare j public.ootd_threads_queue%rowtype; p public.products%rowtype; recent jsonb; plan jsonb;
begin
 update public.ootd_threads_queue set generation_started_at=now() where ticket=run_ticket and source='auto' and state='generating' and generation_started_at is null and dispatched_at>now()-interval '3 minutes' and slot>now() and exists(select 1 from public.ootd_threads_strategy where id and enabled) returning * into j;
 if not found then return null;end if;
 if j.product_id is not null then select * into p from public.products where id=j.product_id and status='active' and deleted_at is null and affiliate_url=j.affiliate_url; if not found then update public.ootd_threads_queue set state='failed',error_code='product_changed' where id=j.id;return null;end if;end if;
 select coalesce(jsonb_agg(c.caption),'[]'::jsonb) into recent from (select caption from public.ootd_threads_queue where id<>j.id and state in ('queued','published') order by slot desc limit 12) c;
 plan:=ootd_private.plan_content('threads',j.slot,j.product_id is not null);
 if j.product_id is not null then
  update public.ootd_threads_queue set style=case when plan->>'stage'='bofu' then 'direct' else 'soft' end where id=j.id returning * into j;
 end if;
 recent:=ootd_private.content_recent(j.slot,recent);
 return jsonb_build_object('content_plan',plan,'style',j.style,'slot',j.slot,'product',case when j.product_id is not null then jsonb_build_object('name',p.name,'note',left(p.note,1000),'sizes',p.sizes,'colors',p.colors) else null end,'affiliate_url',j.affiliate_url,'recent',recent);
end $function$;

CREATE OR REPLACE FUNCTION public.ootd_facebook_editorial_claim(run_ticket uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare j public.ootd_facebook_editorial_jobs%rowtype; recent jsonb;
begin
 update public.ootd_facebook_editorial_jobs set claimed_at=now() where ticket=run_ticket and state='generating' and claimed_at is null and dispatched_at>now()-interval '3 minutes' and slot>now() and exists(select 1 from public.ootd_facebook_editorial_settings where id and enabled) returning * into j;
 if not found then return null;end if;
 select coalesce(jsonb_agg(c.caption),'[]'::jsonb) into recent from (select caption from (select caption,slot from public.ootd_social_queue where editorial and state='draft' union all select caption,slot from public.ootd_threads_queue where source='auto' and state in ('queued','published') and style in ('conversation','education','interaction')) b order by slot desc limit 15) c;
 recent:=ootd_private.content_recent(j.slot,recent);
 return jsonb_build_object('content_plan',ootd_private.plan_content('facebook_editorial',j.slot,false),'style',j.style,'slot',j.slot,'recent',recent);
end $function$;

CREATE OR REPLACE FUNCTION public.ootd_instagram_editorial_claim(run_ticket uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare j public.ootd_instagram_editorial_jobs%rowtype; recent jsonb;
begin
 update public.ootd_instagram_editorial_jobs set claimed_at=now() where ticket=run_ticket and state='generating' and claimed_at is null and dispatched_at>now()-interval '3 minutes' and slot>now() and exists(select 1 from public.ootd_instagram_editorial_settings where id and enabled) returning * into j;
 if not found then return null;end if;
 select coalesce(jsonb_agg(c.caption),'[]'::jsonb) into recent from (select caption from (select caption,slot from public.ootd_social_queue where editorial and state='draft' union all select caption,slot from public.ootd_threads_queue where source='auto' and state in ('queued','published') and style in ('conversation','education','interaction')) b order by slot desc limit 15) c;
 recent:=ootd_private.content_recent(j.slot,recent);
 return jsonb_build_object('content_plan',ootd_private.plan_content('instagram_editorial',j.slot,false),'style',j.style,'slot',j.slot,'recent',recent);
end $function$;

CREATE OR REPLACE FUNCTION public.ootd_journal_claim(run_ticket uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare j public.ootd_journal_jobs%rowtype; products jsonb; recent jsonb;
begin
 update public.ootd_journal_jobs set claimed_at=now() where ticket=run_ticket and state='generating' and claimed_at is null and dispatched_at>now()-interval '3 minutes' and slot>now() and exists(select 1 from public.ootd_journal_settings where id and enabled) returning * into j;
 if not found then return null;end if;
 select coalesce(jsonb_agg(to_jsonb(p)),'[]') into products from (select p.id,p.name,left(p.note,1600) as note,c.name as category from public.products p join public.categories c on c.id=p.category_id where p.status='active' and p.deleted_at is null and c.is_visible order by (select count(*) from public.ootd_journal_articles a where p.id=any(a.product_ids) and a.created_at>now()-interval '30 days'),p.id limit 20)p;
 select coalesce(jsonb_agg(to_jsonb(a)),'[]') into recent from (select title,excerpt,product_ids from public.ootd_journal_articles order by created_at desc limit 20)a;
 return jsonb_build_object('content_plan',ootd_private.plan_content('journal',j.slot,false),'slot',j.slot,'products',products,'recent',recent);
end $function$;


create function ootd_private.planned_product_caption(product_name text,local_slot timestamp without time zone,plan jsonb)
returns text language plpgsql immutable security invoker set search_path='' as $caption$
declare label text; tip text; angle text:=plan->>'angle';
begin
 label:=left(btrim(regexp_replace(regexp_replace(regexp_replace(coalesce(product_name,''),'https?://[^[:space:]]+|www\.[^[:space:]]+|#[[:alnum:]_]+','','gi'),'\m(dijamin viral|pasti viral|terlaris|termurah|best seller|gratis ongkir|stok terbatas|diskon[[:space:]]*[0-9]+)\M','','gi'),'[[:space:]]+',' ','g')),120);
 if label='' then return ootd_private.casual_product_caption(product_name,local_slot);end if;
 tip:=case
 when label ~* '\m(gamis|abaya|kaftan|jubah)\M' then 'Coba bayangkan dipadukan dengan hijab polos dan tas simpel.'
 when label ~* '\m(pashmina|pasmina|bergo|khimar|hijab|jilbab|kerudung)\M' then 'Coba padukan dengan warna atasan yang senada.'
 when label ~* '\m(blouse|blus|kemeja|tunik|kaos|shirt|atasan)\M' then 'Bawahan polos bisa jadi ide padu padannya.'
 when label ~* '\m(celana|kulot|rok|jeans|pants)\M' then 'Coba padukan dengan atasan yang sudah ada di lemari.'
 else 'Pertimbangkan apakah modelnya cocok dengan pakaian yang sudah kamu punya.' end;
 if plan->>'stage'='bofu' then
  return case angle when 'pembeda' then label||'. Lihat detail modelnya dulu, ya.'
   when 'konteks_pakai' then 'Lagi cari referensi outfit? '||label||'. Cek detailnya dulu.'
   when 'pilihan_model' then 'Suka model seperti ini? '||label||'. Boleh lihat pilihan produknya.'
   else label||'. Kalau menarik buatmu, cek detail produknya.' end;
 end if;
 return case angle when 'detail_nyata' then label||'. '||tip
  when 'padu_padan' then 'Ide padu padan kali ini: '||label||'. '||tip
  when 'pertimbangan' then 'Sebelum pilih, bayangkan kombinasinya di lemari sendiri. '||label||'. '||tip
  when 'kebutuhan' then 'Punya rencana outfit tapi belum tahu mau dipadukan dengan apa? '||label||'. '||tip
  when 'perbandingan' then 'Nggak harus menambah banyak pakaian baru. '||label||'. '||tip
  else 'Warna dan detail bisa jadi awal menentukan padu padan. '||label||'. '||tip end;
end $caption$;
revoke all on function ootd_private.planned_product_caption(text,timestamp without time zone,jsonb) from public,anon,authenticated,service_role;
grant execute on function ootd_private.planned_product_caption(text,timestamp without time zone,jsonb) to service_role;

CREATE OR REPLACE FUNCTION ootd_private.social_schedule_minute(local_slot timestamp without time zone)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare cfg public.ootd_social_settings%rowtype; utc_slot timestamptz:=local_slot at time zone 'Asia/Jakarta'; r jsonb; channel text; requested text; chosen text; target text; picked record; saved_caption text; paths text[]; photos text[]; videos text[]; wanted integer; cooldown integer; n integer; manual uuid; seasonal_intro text; plan jsonb;
begin
 if not pg_try_advisory_xact_lock(704481122::bigint) then return;end if;
 select * into cfg from public.ootd_social_settings where id=true;
 if not cfg.enabled then return;end if;
 cooldown:=coalesce((cfg.calendar->>'cooldown')::integer,1);
 for r in select * from ootd_private.social_calendar_slots(cfg,local_slot) loop
  channel:=r->>'channel';requested:=r->>'kind';wanted:=coalesce((r->>'photo_count')::integer,0);manual:=nullif(r->>'product_id','')::uuid;
  if channel not in ('facebook','instagram') or requested not in ('auto','photo','multi','reels','text','stories') or (requested='text' and channel<>'facebook') or (requested='stories' and channel<>'instagram') then continue;end if;
  -- Existing slots cannot be regenerated; auto has no separate target until media is selected.
  if requested='auto' and exists(select 1 from public.ootd_social_queue q where split_part(q.platform,'_',1)=channel and q.slot=utc_slot) then continue;end if;
  for picked in select p.id,p.name,p.note,p.affiliate_url,p.video_paths,p.video_path from public.products p
   where p.status='active' and p.deleted_at is null and length(coalesce(p.affiliate_url,''))>0 and (manual is null or p.id=manual)
   and (requested='reels' or not exists(select 1 from public.ootd_social_queue q where q.product_id=p.id and q.state<>'deleted' and (case when cfg.calendar is null then q.platform=channel||case when requested='reels' then '_reels' else '_feed' end else split_part(q.platform,'_',1)=channel end) and q.slot>utc_slot-make_interval(days=>cooldown) and q.slot<=utc_slot))
   order by (select max(q.slot) from public.ootd_social_queue q where q.product_id=p.id and split_part(q.platform,'_',1)=channel and q.slot<utc_slot and q.state='draft' and q.archived_at is null) asc nulls first,
   case when manual is null and extract(isodow from local_slot) not in (1,4) then ootd_private.content_priority((select c.slug from public.categories c where c.id=p.category_id),local_slot::date) else 0 end desc,md5(p.id::text||local_slot::text) loop
    select coalesce(array_agg(i.url order by i.position,i.id),'{}') into photos from public.product_images i where i.product_id=picked.id and i.url is not null and not exists(select 1 from public.ootd_social_queue q where split_part(q.platform,'_',1)=channel and i.url=any(q.media_paths));
    select coalesce(array_agg(v order by last_used asc nulls first,md5(v||local_slot::text)),'{}') into videos from (
     select distinct v,(select max(q.slot) from public.ootd_social_queue q where split_part(q.platform,'_',1)=channel and q.slot<utc_slot and q.state='draft' and q.archived_at is null and v=any(q.media_paths)) as last_used
     from unnest(coalesce(nullif(picked.video_paths,'{}'),case when picked.video_path is not null then array[picked.video_path] else '{}'::text[] end)) x(v)
     where exists(select 1 from storage.objects o where o.bucket_id='product-videos' and o.name=v)
     and not exists(select 1 from public.ootd_social_queue q where split_part(q.platform,'_',1)=channel and q.state='draft' and q.archived_at is null and q.slot>utc_slot-interval '6 hours' and q.slot<utc_slot and v=any(q.media_paths))
    ) candidates;
    chosen:=requested;
    if chosen='auto' then chosen:=case when cardinality(videos)>0 then 'reels' when cardinality(photos)>1 then 'multi' when cardinality(photos)>0 then 'photo' else null end;end if;
    paths:=null;
    if chosen='photo' and cardinality(photos)>0 then paths:=photos[1:1];
    elsif chosen='multi' and cardinality(photos)>=(case when wanted=0 then 2 else greatest(wanted,2) end) then paths:=photos[1:(case when wanted=0 then 4 else least(wanted,10) end)];
    elsif chosen='reels' and cardinality(videos)>0 then paths:=videos[1:1];
    elsif chosen='stories' then if cardinality(photos)>0 then paths:=photos[1:1];elsif cardinality(videos)>0 then paths:=videos[1:1];end if;
    elsif chosen='text' then paths:='{}'::text[];end if;
    if paths is null then continue;end if;
    target:=channel||case when chosen='reels' then '_reels' when chosen='text' then '_text' when chosen='stories' then '_stories' else '_feed' end;
    if exists(select 1 from public.ootd_social_queue q where q.platform=target and q.slot=utc_slot) then exit;end if;
    saved_caption:=null;
    if cfg.caption_mode='stored' then select h.caption into saved_caption from public.ootd_caption_history h where h.product_id=picked.id and h.platform=channel order by h.created_at desc limit 1;end if;
    -- Explicit stored captions retain their original copy. A new fallback caption
    -- gets its strategy before generation, even when the AI provider is offline.
    if nullif(saved_caption,'') is null and target in ('facebook_reels','facebook_feed','facebook_text','instagram_reels','instagram_feed') then
     plan:=ootd_private.plan_content(target,utc_slot,true);
     saved_caption:=ootd_private.planned_product_caption(picked.name,local_slot,plan);
    end if;
    if manual is null then
     seasonal_intro:=ootd_private.seasonal_product_intro(picked.id,local_slot::date);
     if seasonal_intro is not null and coalesce(saved_caption,'') not ilike '%'||seasonal_intro||'%' then saved_caption:=seasonal_intro||E'\n\n'||coalesce(nullif(saved_caption,''),ootd_private.casual_product_caption(picked.name,local_slot));end if;
    end if;
    insert into public.ootd_social_queue(platform,slot,product_id,product_name,caption,affiliate_url,content_kind,media_paths)
     values(target,utc_slot,picked.id,picked.name,case when coalesce(saved_caption,'') ilike '%#afiliasi%' then saved_caption else coalesce(nullif(saved_caption,''),ootd_private.casual_product_caption(picked.name,local_slot))||E'\n\n#afiliasi' end,picked.affiliate_url,chosen,paths) on conflict(platform,slot) do nothing;
    get diagnostics n=row_count;
    if n>0 then insert into public.ootd_social_events(event) values('draft_created');end if;
    exit;
  end loop;
 end loop;
end $function$;
