-- P2.3: capacity-aware targets for new plans only. Existing rows and owner targets are immutable.
create or replace function ootd_private.plan_content(p_surface text,p_slot timestamptz,p_commercial boolean)
returns jsonb language plpgsql security invoker set search_path='' as $plan$
declare existing public.ootd_content_plans%rowtype; plan_channel text; chosen text; chosen_angle text; chosen_topic text; chosen_category text;
 target_tofu integer;target_mofu integer;target_bofu integer; total integer; commercial_count integer; expected_tofu numeric; expected_mofu numeric; expected_bofu numeric; last_two text[]; next_two text[];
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
 select count(*),count(*) filter(where p.commercial) into total,commercial_count from public.ootd_content_plans p where split_part(p.surface,'_',1)=plan_channel and p.slot between p_slot-interval '14 days' and p_slot+interval '3 days';
 -- Include the slot being assigned. A target cannot require more TOFU than
 -- editorial slots or more BOFU than commercial slots. MOFU absorbs the residual.
 total:=total+1;
 commercial_count:=commercial_count+case when p_commercial then 1 else 0 end;
 expected_tofu:=least(target_tofu*total::numeric/100,total-commercial_count);
 expected_bofu:=least(target_bofu*total::numeric/100,commercial_count);
 expected_mofu:=total-expected_tofu-expected_bofu;
 select array_agg(funnel_stage order by slot desc,surface desc) into last_two from (
 select funnel_stage,slot,surface from public.ootd_content_plans p where split_part(p.surface,'_',1)=plan_channel and (p.slot,p.surface)<(p_slot,p_surface) order by slot desc,surface desc limit 2
 ) last;
 select array_agg(funnel_stage order by slot,surface) into next_two from (
 select funnel_stage,slot,surface from public.ootd_content_plans p where split_part(p.surface,'_',1)=plan_channel and (p.slot,p.surface)>(p_slot,p_surface) order by slot,surface limit 2
 ) following;
 select s.stage into chosen from (values ('tofu',target_tofu,expected_tofu),('mofu',target_mofu,expected_mofu),('bofu',target_bofu,expected_bofu)) s(stage,weight,expected)
 where s.weight>0 and ((p_commercial and s.stage in ('mofu','bofu')) or (not p_commercial and s.stage in ('tofu','mofu')))
 and not (s.stage='bofu' and (coalesce(last_two=array['bofu','bofu'],false) or coalesce(next_two=array['bofu','bofu'],false) or coalesce(last_two[1]='bofu' and next_two[1]='bofu',false)))
 order by (s.expected-(select count(*) from public.ootd_content_plans p where split_part(p.surface,'_',1)=plan_channel and p.slot between p_slot-interval '14 days' and p_slot+interval '3 days' and p.funnel_stage=s.stage)) desc,s.stage limit 1;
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
