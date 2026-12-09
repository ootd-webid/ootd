begin;
do $test$
declare q uuid:=gen_random_uuid(); due timestamptz:=now()+interval '9 hours'; n int;
begin
 insert into public.ootd_social_queue(id,platform,slot,product_name,caption,affiliate_url,content_kind,media_paths,editorial,comment_hashtags,created_at,edited_at)
 values(q,'facebook_text',due,'Branding OOTD','Pilih warna netral dan detail sederhana supaya pakaian sehari-hari mudah dipadukan.','','text','{}',true,'{}',now(),now());
 insert into public.ootd_facebook_editorial_jobs(slot,style,state,queue_id,provider) values(due,'inspiration','ready',q,'openai');
 if ootd_private.refresh_source('editorial',q) is null then raise exception 'Original generated timestamp rejected';end if;
 n:=public.ootd_draft_refresh_enqueue();
 if not exists(select 1 from public.ootd_draft_refresh_jobs where kind='editorial' and target=q and state='queued') then raise exception 'Original editorial not enqueued';end if;
 update public.ootd_social_queue set caption='Narasi yang sudah disunting manual setelah dibuat agar lebih relevan dengan keseharian pembaca.' where id=q;
 if ootd_private.refresh_source('editorial',q) is not null then raise exception 'Edited revision eligible';end if;
end $test$;
rollback;
