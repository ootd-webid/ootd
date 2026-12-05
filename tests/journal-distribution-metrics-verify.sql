-- Package 4 isolated fixture. All changes roll back.
begin;
do $$begin
 if has_function_privilege('anon','public.ootd_record_journal_metric(text,text,text,text,integer)','execute') or has_function_privilege('authenticated','public.ootd_record_journal_metric(text,text,text,text,integer)','execute') or has_table_privilege('anon','public.ootd_journal_distribution','select') or has_table_privilege('authenticated','public.ootd_journal_metrics_daily','select') then raise exception 'journal analytics exposed';end if;
 if ootd_private.fashion_tags('Kulot Palazzo Wanita','bawahan')<>array['#OOTD','#FashionIndonesia','#KulotPalazzo','#PaduPadan'] then raise exception 'kulot taxonomy';end if;
 if (ootd_private.comment_tag_bank('Kulot Palazzo Wanita','bawahan'))[1]<>'#KulotStyle' then raise exception 'specific hashtag priority';end if;
end $$;
update public.ootd_traffic_budget set minute_count=0,day_count=0 where id;
insert into public.categories(id,name,is_visible) values('94000000-0000-4000-8000-000000000010','Fixture metrics',true);
update public.products set category_id='94000000-0000-4000-8000-000000000010',slug='fixture-journal-product',status='active',deleted_at=null where id='20000000-0000-4000-8000-000000000001';
insert into public.ootd_journal_articles(id,slug,title,excerpt,body,product_ids) values
 ('94000000-0000-4000-8000-000000000001','fixture-insights','Panduan fixture','Ringkasan artikel untuk pengujian narasi.',repeat('Pilih bahan yang sesuai kebutuhan. ',10),array['20000000-0000-4000-8000-000000000001'::uuid]),
 ('94000000-0000-4000-8000-000000000002','fixture-private','Panduan privat','Ringkasan artikel untuk pengujian privat.',repeat('Sesuaikan pakaian dengan kebutuhan. ',10),'{}');
update public.ootd_journal_audio_jobs set state='ready',storage_path=id::text||'/94000000-0000-4000-8000-000000000099.mp3',duration_seconds=120,bytes=960000 where article_id='94000000-0000-4000-8000-000000000001';
update public.ootd_journal_articles set status='published' where slug='fixture-insights';
set local role service_role;
do $$begin
 if not public.ootd_record_journal_metric('view','fixture-insights','google') or not public.ootd_record_journal_metric('audio_start','fixture-insights','google') or not public.ootd_record_journal_metric('audio_complete','fixture-insights','google') or not public.ootd_record_journal_metric('product_click','fixture-insights','facebook','fixture-journal-product') then raise exception 'valid engagement refused';end if;
 if public.ootd_record_journal_metric('view','fixture-private','google') or public.ootd_record_journal_metric('product_click','fixture-insights','google','wrong-product') or public.ootd_record_journal_metric('lcp','fixture-insights','google',null,-1) or public.ootd_record_journal_metric('view','fixture-insights','unknown') then raise exception 'invalid event accepted';end if;
 perform public.ootd_record_journal_metric('lcp','fixture-insights','google',null,1000);
 perform public.ootd_record_journal_metric('lcp','fixture-insights','google',null,1100);
 perform public.ootd_record_journal_metric('lcp','fixture-insights','google',null,2471);
 perform public.ootd_record_journal_metric('lcp','fixture-insights','google',null,4200);
end $$;
reset role;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000001","email":"ootd.web.id@gmail.com","app_metadata":{"role":"admin"},"aal":"aal2","session_id":"10000000-0000-4000-8000-000000000001"}',true);
do $$declare d date:=(now() at time zone 'Asia/Jakarta')::date;r jsonb;rev bigint;begin
 r:=public.ootd_journal_metrics_report(d,d,null);
 if (r->'totals'->>'view')::int is distinct from 1 or (r->'totals'->>'product_click')::int is distinct from 1 or (r->'performance'->'lcp'->>'p75')::int is distinct from 2500 or (r->'performance'->'lcp'->>'samples')::int is distinct from 4 then raise exception 'journal metrics report mismatch';end if;
 r:=public.ootd_journal_metrics_report(d,d,'google');if r->'totals'?'product_click' then raise exception 'source filter mismatch';end if;
 select revision into rev from public.ootd_journal_articles where slug='fixture-insights';
 insert into public.ootd_journal_distribution(article_id,article_revision,channel,slot,caption) values('94000000-0000-4000-8000-000000000001',rev,'facebook',now(),'Caption Facebook');
 insert into public.ootd_journal_distribution(article_id,article_revision,channel,slot,caption) values('94000000-0000-4000-8000-000000000001',rev,'threads',now(),'Caption Threads');
 update public.ootd_journal_distribution set state='published',remote_url='https://www.facebook.com/fixture' where channel='facebook';
 update public.ootd_journal_distribution set state='failed' where channel='threads';
 update public.ootd_journal_distribution set state='planned' where channel='threads';
 if (select state from public.ootd_journal_distribution where channel='facebook') is distinct from 'published' then raise exception 'other channel receipt changed';end if;
 begin update public.ootd_journal_distribution set state='planned' where channel='facebook';raise exception 'published record replay';exception when raise_exception then if sqlerrm<>'distribution_locked' then raise;end if;end;
 begin insert into public.ootd_journal_distribution(article_id,article_revision,channel,slot,caption) values('94000000-0000-4000-8000-000000000001',rev+1,'instagram',now(),'Stale caption');raise exception 'stale distribution accepted';exception when raise_exception then if sqlerrm<>'distribution_revision_changed' then raise;end if;end;
end $$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000002","email":"member@example.invalid","app_metadata":{"role":"admin"},"aal":"aal2","session_id":"10000000-0000-4000-8000-000000000002"}',true);
do $$begin
 if exists(select 1 from public.ootd_journal_distribution) then raise exception 'member distribution exposed';end if;
 begin perform public.ootd_journal_metrics_report(current_date,current_date,null);raise exception 'member metrics exposed';exception when insufficient_privilege then null;end;
end $$;
reset role;
rollback;
select 'PASS Journal metrics, histogram, permissions, taxonomy, distribution isolation' as result;
