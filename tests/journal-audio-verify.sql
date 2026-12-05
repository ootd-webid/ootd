-- Isolated PostgreSQL fixture only; exercise real migrations with synthetic articles.
begin;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000001","email":"ootd.web.id@gmail.com","app_metadata":{"role":"admin"},"aal":"aal2","session_id":"10000000-0000-4000-8000-000000000001"}',true);
insert into public.ootd_journal_articles(id,slug,title,excerpt,body) values
 ('91000000-0000-4000-8000-000000000001','fixture-narration','Panduan fixture','Ringkasan artikel untuk pengujian narasi.',repeat('Pilih bahan yang sesuai kebutuhan. ',10));
do $$begin
 if not exists(select 1 from public.ootd_journal_audio_jobs where article_id='91000000-0000-4000-8000-000000000001' and state='queued' and article_revision=0) then raise exception 'draft audio not queued';end if;
 begin update public.ootd_journal_articles set status='published' where slug='fixture-narration';raise exception 'published without ready audio';exception when raise_exception then if sqlerrm<>'journal_audio_required' then raise;end if;end;
 if has_function_privilege('authenticated','public.ootd_journal_audio_claim()','execute') then raise exception 'worker exposed';end if;
end $$;
reset role;
set local role anon;
do $$begin
 if exists(select 1 from public.ootd_journal_audio_jobs where article_id='91000000-0000-4000-8000-000000000001') then raise exception 'draft metadata exposed';end if;
end $$;
reset role;
set local role service_role;
do $$declare j jsonb;begin
 j:=public.ootd_journal_audio_claim();if j is null then raise exception 'claim missing';end if;
 if public.ootd_journal_audio_claim() is not null then raise exception 'duplicate claim';end if;
 -- Editing during synthesis invalidates the lease.
 update public.ootd_journal_articles set body=body||' Perubahan terbaru.' where slug='fixture-narration';
 if public.ootd_journal_audio_finish((j->>'id')::uuid,(j->>'lease')::uuid,null,120,960000,'gemini-3.8-flash-tts','Kore') then raise exception 'stale receipt accepted';end if;
 j:=public.ootd_journal_audio_claim();if j is null then raise exception 'revision not requeued';end if;
 if not public.ootd_journal_audio_finish((j->>'id')::uuid,(j->>'lease')::uuid,'tts_http_429') then raise exception 'failure not recorded';end if;
 j:=public.ootd_journal_audio_claim();if j is null then raise exception 'retry not claimable';end if;
 if not public.ootd_journal_audio_finish((j->>'id')::uuid,(j->>'lease')::uuid,'tts_http_429') then raise exception 'second failure not recorded';end if;
 if public.ootd_journal_audio_claim() is not null then raise exception 'retry budget ignored';end if;
end $$;
reset role;
set local role authenticated;
do $$begin
 if not public.ootd_journal_audio_retry('91000000-0000-4000-8000-000000000001') then raise exception 'owner retry denied';end if;
 if public.ootd_journal_audio_retry('91000000-0000-4000-8000-000000000001') then raise exception 'duplicate retry';end if;
end $$;
reset role;
set local role service_role;
do $$declare j jsonb;begin
 j:=public.ootd_journal_audio_claim();if j is null then raise exception 'retry not queued';end if;
 if not public.ootd_journal_audio_finish((j->>'id')::uuid,(j->>'lease')::uuid,null,120,960000,'gemini-3.8-flash-tts','Kore') then raise exception 'valid receipt rejected';end if;
 if public.ootd_journal_audio_finish((j->>'id')::uuid,(j->>'lease')::uuid,null,120,960000,'gemini-3.8-flash-tts','Kore') then raise exception 'receipt replay accepted';end if;
 if public.ootd_journal_audio_public_path('fixture-narration',1) is not null then raise exception 'draft audio signed';end if;
end $$;
reset role;
set local role authenticated;
update public.ootd_journal_articles set status='published' where slug='fixture-narration';
reset role;
set local role anon;
do $$begin
 if (select count(*) from public.ootd_journal_audio_jobs where article_id='91000000-0000-4000-8000-000000000001' and article_revision=1 and duration_seconds=120)<>1 then raise exception 'current public audio missing';end if;
 if exists(select 1 from public.ootd_journal_audio_jobs where article_id='91000000-0000-4000-8000-000000000001' and article_revision=0) then raise exception 'stale audio exposed';end if;
 if has_column_privilege('anon','public.ootd_journal_audio_jobs','storage_path','select') then raise exception 'path exposed';end if;
end $$;
reset role;
set local role service_role;
do $$begin
 if public.ootd_journal_audio_public_path('fixture-narration',0) is not null or public.ootd_journal_audio_public_path('fixture-narration',1) is null then raise exception 'public revision mismatch';end if;
end $$;
reset role;
set local role authenticated;
update public.ootd_journal_articles set status='draft' where slug='fixture-narration';
update public.ootd_journal_articles set body=body||' Revisi tanpa narasi.' where slug='fixture-narration';
update public.ootd_journal_articles set status='published',publish_without_audio=true where slug='fixture-narration';
do $$begin
 if (select publish_without_audio from public.ootd_journal_articles where slug='fixture-narration') then raise exception 'override must be one-shot';end if;
 begin update public.ootd_journal_articles set body=body||' Revisi lagi.' where slug='fixture-narration';raise exception 'inherited audio override';exception when raise_exception then if sqlerrm<>'journal_audio_required' then raise;end if;end;
end $$;
reset role;
set local role service_role;
do $$begin
 if public.ootd_journal_audio_public_path('fixture-narration',1) is not null then raise exception 'old playback survived revision change';end if;
end $$;
reset role;
-- Automatic publisher must leave a due draft pending until its exact audio is ready.
insert into public.categories(id,name,is_visible) values('91000000-0000-4000-8000-000000000010','Fixture narration',true);
update public.products set category_id='91000000-0000-4000-8000-000000000010',status='active',deleted_at=null where id='20000000-0000-4000-8000-000000000001';
insert into public.ootd_journal_articles(id,slug,title,excerpt,body,product_ids) values
 ('91000000-0000-4000-8000-000000000002','fixture-auto-audio','Panduan jadwal fixture','Ringkasan artikel otomatis untuk pengujian.',repeat('Sesuaikan pakaian dengan kebutuhan. ',10),array['20000000-0000-4000-8000-000000000001'::uuid]);
insert into public.ootd_journal_jobs(day,slot,state,article_id,article_revision) values((now() at time zone 'Asia/Jakarta')::date,now()-interval '1 minute','ready','91000000-0000-4000-8000-000000000002',0);
update public.ootd_journal_settings set enabled=true,auto_publish=true where id;
select public.ootd_journal_tick();
do $$begin
 if (select status from public.ootd_journal_articles where slug='fixture-auto-audio')<>'draft' then raise exception 'auto publish without audio';end if;
end $$;
update public.ootd_journal_audio_jobs set state='ready',storage_path=id::text||'/91000000-0000-4000-8000-000000000099.mp3',duration_seconds=120,bytes=960000 where article_id='91000000-0000-4000-8000-000000000002';
select public.ootd_journal_tick();
do $$begin
 if (select status from public.ootd_journal_articles where slug='fixture-auto-audio')<>'published' then raise exception 'auto publish with ready audio blocked';end if;
 if (select state from public.ootd_journal_jobs where article_id='91000000-0000-4000-8000-000000000002')<>'published' then raise exception 'auto receipt missing';end if;
end $$;
rollback;
select 'PASS journal audio queue, revision, retry, permissions and publication' as result;
