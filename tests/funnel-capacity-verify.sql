-- Runs only in the isolated rollback transaction in CI.
do $test$
declare base timestamptz:=now()+interval '100 days'; assigned jsonb; original jsonb; i integer; stage text; run_length integer:=0; r record;
begin
 if has_function_privilege('anon','ootd_private.plan_content(text,timestamptz,boolean)','execute') or has_function_privilege('authenticated','ootd_private.plan_content(text,timestamptz,boolean)','execute') then raise exception 'private planner exposed';end if;
 update public.ootd_funnel_targets set tofu=50,mofu=30,bofu=20 where channel='threads';
 -- 4 editorial TOFU, 4 commercial MOFU, 2 commercial BOFU.
 -- The next commercial slot has 4/11 possible TOFU, so MOFU absorbs the shortfall.
 for i in 1..10 loop
  stage:=case when i<=4 then 'tofu' when i in (5,7) then 'bofu' else 'mofu' end;
  insert into public.ootd_content_plans(surface,slot,commercial,funnel_stage,angle,topic)
  values('threads',base+make_interval(hours=>i),i>4,stage,
   case stage when 'tofu' then 'warna_senada' when 'bofu' then 'pembeda' else 'detail_nyata' end,
   case stage when 'tofu' then 'Padu padan warna dan aksen' when 'bofu' then 'Satu pembeda produk yang diketahui' else 'Detail model yang patut diperhatikan' end);
 end loop;
 assigned:=ootd_private.plan_content('threads',base+interval '11 hours',true);
 if assigned->>'stage'<>'mofu' then raise exception 'unachievable TOFU capacity not absorbed by MOFU: %',assigned;end if;
 original:=assigned;
 -- Owner target changes still affect only unassigned plans.
 update public.ootd_funnel_targets set tofu=0,mofu=100,bofu=0 where channel='threads';
 if ootd_private.plan_content('threads',base+interval '11 hours',true)<>original then raise exception 'assigned plan mutated';end if;
 if ootd_private.plan_content('threads',base+interval '12 hours',true)->>'stage'<>'mofu' then raise exception 'zero BOFU target ignored';end if;
 if ootd_private.plan_content('threads',base+interval '13 hours',false)->>'stage'<>'mofu' then raise exception 'zero TOFU target ignored';end if;
 -- With simultaneous preceding surfaces, the chronological nearest predecessor
 -- is the later surface (reels), not the earlier editorial surface.
 update public.ootd_funnel_targets set tofu=0,mofu=10,bofu=90 where channel='facebook';
 insert into public.ootd_content_plans(surface,slot,commercial,funnel_stage,angle,topic) values
 ('facebook_editorial',base,false,'tofu','warna_senada','Padu padan warna dan aksen'),
 ('facebook_reels',base,true,'bofu','pembeda','Satu pembeda produk yang diketahui'),
 ('facebook_reels',base+interval '2 hours',true,'bofu','pembeda','Satu pembeda produk yang diketahui');
 assigned:=ootd_private.plan_content('facebook_reels',base+interval '1 hour',true);
 if assigned->>'stage'<>'mofu' then raise exception 'same-slot predecessor allowed triple BOFU: %',assigned;end if;
 for i in reverse 24..3 loop
  perform ootd_private.plan_content('facebook_reels',base+make_interval(hours=>i),true);
 end loop;
 for r in select funnel_stage from public.ootd_content_plans where split_part(surface,'_',1)='facebook' and slot>=base order by slot,surface loop
  run_length:=case when r.funnel_stage='bofu' then run_length+1 else 0 end;
  if run_length>2 then raise exception 'BOFU run exceeds two';end if;
 end loop;
 if ootd_private.plan_content('journal',base,false)->>'stage' not in ('tofu','mofu') then raise exception 'Journal BOFU not allowed';end if;
end $test$;
