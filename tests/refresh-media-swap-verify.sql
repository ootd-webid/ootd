begin;
do $test$
declare q uuid:=gen_random_uuid(); aid uuid:=gen_random_uuid(); ej uuid:=gen_random_uuid(); aj uuid:=gen_random_uuid(); product uuid;
 due timestamptz:=now()+interval '10 hours'; js timestamptz:=now()+interval '12 hours'; old_caption text:='Warna netral membantu menyusun padu padan yang sederhana untuk kegiatan sehari-hari.'; new_caption text:='Aku suka ide memadukan warna krem dan cokelat, lalu memilih satu aksen supaya outfit nggak terasa ramai.';
 snap text; lease uuid; claim jsonb; generation_ticket uuid:=gen_random_uuid(); candidate jsonb; old_rev bigint; old_audio_rev bigint; old_asset text; new_asset text; audio_asset text;
begin
 select p.id into product from public.products p join public.categories c on c.id=p.category_id where p.status='active' and p.deleted_at is null and c.is_visible limit 1;
 if product is null then raise exception 'Catalog fixture missing';end if;
 update public.ootd_story_control set enabled=true,enabled_since=now()-interval '1 hour' where id;
 update public.ootd_instagram_editorial_settings set enabled=true,enabled_since=now()-interval '1 hour',times=array[to_char(due at time zone 'Asia/Jakarta','HH24:MI')] where id;
 insert into public.ootd_social_queue(id,platform,slot,product_name,caption,affiliate_url,content_kind,media_paths,editorial,comment_hashtags)
 values(q,'instagram_feed',due,'Branding OOTD',old_caption,'','photo',array[q::text||'.jpg'],true,'{}') returning revision into old_rev;
 insert into public.ootd_instagram_editorial_jobs(slot,style,state,queue_id,provider) values(due,'inspiration','ready',q,'template');
 old_asset:=q::text||'/'||gen_random_uuid()::text||'.jpg';
 insert into storage.objects(id,bucket_id,name,metadata) values(gen_random_uuid(),'ootd-instagram-editorial',q::text||'.jpg',jsonb_build_object('size',1024)),(gen_random_uuid(),'ootd-story-media',old_asset,jsonb_build_object('size',1024));
 insert into public.ootd_story_jobs(queue_id,draft_revision,slot,state,asset_path) values(q,old_rev,due,'ready',old_asset);
 snap:=ootd_private.refresh_source('editorial',q)->>'snapshot';
 insert into public.ootd_draft_refresh_jobs(id,kind,target,slot,snapshot,state,attempts,output,provider) values(ej,'editorial',q,due,snap,'candidate',1,jsonb_build_object('caption',new_caption),'openai');
 claim:=public.ootd_refresh_media_claim('editorial');
 if claim->>'id' is distinct from ej::text or claim->>'caption' is distinct from new_caption or claim->>'style' is distinct from 'inspiration' then raise exception 'Wrong editorial replacement claim';end if;
 lease:=(claim->>'lease')::uuid;new_asset:=q::text||'/'||lease::text||'.jpg';
 if public.ootd_refresh_media_finish(ej,lease) or public.ootd_refresh_media_apply(ej)<>'not_ready' then raise exception 'Missing media accepted';end if;
 insert into storage.objects(id,bucket_id,name,metadata) values(gen_random_uuid(),'ootd-instagram-editorial',new_asset,jsonb_build_object('size',1024));
 if public.ootd_refresh_media_finish(ej,lease) then raise exception 'Partial media accepted';end if;
 insert into storage.objects(id,bucket_id,name,metadata) values(gen_random_uuid(),'ootd-story-media',new_asset,jsonb_build_object('size',1024));
 if not public.ootd_refresh_media_finish(ej,lease) or public.ootd_refresh_media_finish(ej,lease) then raise exception 'Replacement receipt invalid or replayed';end if;
 if (select caption from public.ootd_social_queue where id=q)<>old_caption or (select asset_path from public.ootd_story_jobs where queue_id=q)<>old_asset then raise exception 'Candidate overwrote original before atomic swap';end if;
 if public.ootd_refresh_media_apply(ej)<>'applied' then raise exception 'Editorial swap failed';end if;
 if not exists(select 1 from public.ootd_social_queue sq join public.ootd_story_jobs s on s.queue_id=sq.id where sq.id=q and sq.caption=new_caption and sq.slot=due and sq.revision=old_rev+1 and sq.media_paths=array[new_asset] and s.asset_path=new_asset and s.draft_revision=sq.revision and ootd_private.editorial_asset_current(sq) and ootd_private.story_source_current(s,false)) then raise exception 'Editorial revision or Story asset mismatch';end if;
 if not exists(select 1 from storage.objects where bucket_id='ootd-story-media' and name=old_asset) then raise exception 'Original asset destroyed';end if;

 insert into public.ootd_journal_articles(id,slug,title,excerpt,body,topic,product_ids,status)
 values(aid,'fixture-refresh-audio','Panduan lama untuk padu padan','Ringkasan artikel lama yang tetap tersedia sebelum penggantian.',repeat('Pilih warna yang sesuai dengan isi lemari sendiri. ',30),'Panduan',array[product],'draft') returning revision,narration_revision into old_rev,old_audio_rev;
 update public.ootd_journal_audio_jobs set state='ready',storage_path=id::text||'/'||gen_random_uuid()::text||'.mp3',duration_seconds=120,bytes=960000 where article_id=aid and article_revision=old_audio_rev;
 insert into public.ootd_journal_jobs(day,slot,state,article_id,article_revision) values((js at time zone 'Asia/Jakarta')::date,js,'ready',aid,old_rev);
 snap:=ootd_private.refresh_source('journal',aid)->>'snapshot';
 candidate:=jsonb_build_object('title','Ide padu padan dengan warna netral','excerpt','Cara memadukan warna netral dengan aksesori sederhana dari lemari sendiri.','body',repeat('Coba pilih satu warna dasar dan satu aksen yang cocok dengan koleksi sendiri. ',30),'topic','Padu padan','product_ids',jsonb_build_array(product));
 insert into public.ootd_draft_refresh_jobs(id,kind,target,slot,snapshot,state,attempts,ticket,dispatched_at)
 values(aj,'journal',aid,js,snap,'generating',1,generation_ticket,now());
 if public.ootd_draft_refresh_claim(generation_ticket,'journal') is null then raise exception 'Journal generation claim missing';end if;
 if public.ootd_draft_refresh_finish(generation_ticket,candidate||jsonb_build_object('product_ids','invalid'),'gemini',null) then raise exception 'Malformed Journal product list accepted';end if;
 generation_ticket:=gen_random_uuid();
 update public.ootd_draft_refresh_jobs set state='generating',attempts=2,ticket=generation_ticket,dispatched_at=now(),claimed_at=null where id=aj;
 if public.ootd_draft_refresh_claim(generation_ticket,'journal') is null then raise exception 'Journal retry claim missing';end if;
 if not public.ootd_draft_refresh_finish(generation_ticket,candidate,'gemini',null) then raise exception 'Valid Journal candidate rejected';end if;
 claim:=public.ootd_refresh_media_claim('journal');
 if claim->>'id' is distinct from aj::text or claim->>'title' is distinct from 'Ide padu padan dengan warna netral' then raise exception 'Wrong audio claim';end if;
 lease:=(claim->>'lease')::uuid;audio_asset:=aj::text||'/'||lease::text||'.mp3';
 if public.ootd_refresh_media_finish(aj,lease,null,120,960000,'gemini-3.8-flash-tts','Kore') then raise exception 'Missing MP3 accepted';end if;
 insert into storage.objects(id,bucket_id,name,metadata) values(gen_random_uuid(),'ootd-journal-audio',audio_asset,jsonb_build_object('size',960000));
 if not public.ootd_refresh_media_finish(aj,lease,null,120,960000,'gemini-3.8-flash-tts','Kore') then raise exception 'Audio candidate not ready';end if;
 if (select narration_revision from public.ootd_journal_articles where id=aid)<>old_audio_rev then raise exception 'Audio changed before swap';end if;
 if public.ootd_refresh_media_apply(aj)<>'applied' then raise exception 'Journal swap failed';end if;
 if not exists(select 1 from public.ootd_journal_articles a join public.ootd_journal_jobs p on p.article_id=a.id and p.article_revision=a.revision join public.ootd_journal_audio_jobs n on n.article_id=a.id and n.article_revision=a.narration_revision where a.id=aid and a.slug='fixture-refresh-audio' and a.status='draft' and a.narration_revision=old_audio_rev+1 and p.slot=js and p.state='ready' and n.state='ready' and n.storage_path=audio_asset) then raise exception 'Journal revision, schedule or audio mismatch';end if;
 if public.ootd_journal_audio_public_path('fixture-refresh-audio',old_audio_rev+1) is not null then raise exception 'Draft candidate audio publicly exposed';end if;
 if has_function_privilege('anon','public.ootd_refresh_media_claim(text)','execute') or has_function_privilege('authenticated','public.ootd_refresh_media_apply(uuid)','execute') then raise exception 'Refresh media worker exposed';end if;
 if exists(select 1 from public.ootd_social_publications where queue_id=q) then raise exception 'Refresh published content';end if;
end $test$;
rollback;
