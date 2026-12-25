-- One-time owner-authorized recovery ONLY after compatible schema and Edge bundle are live.
-- Review matching IDs and upcoming slots first; run only once for the reviewed batch.
-- This reopens generation, never publication, and does not change scheduled times or media.
-- SELECT id,slot,style,error_code FROM public.ootd_threads_queue WHERE ... same predicate below.
update public.ootd_threads_queue q set state='generating',generation_attempts=1,
 ticket=null,dispatched_at=null,generation_started_at=null,error_code=null,updated_at=now()
where q.state='failed' and q.source='auto' and q.error_code in ('ai_http_429','ai_http_503')
 and q.generation_attempts=2 and q.publish_attempts=0
 and q.remote_id is null and q.video_container_id is null and q.video_container_fingerprint is null
 and q.provider is null and q.caption='Menyiapkan caption'
 and q.dispatched_at<now()-interval '5 minutes'
 and q.slot>now()+interval '30 minutes' and q.slot<=now()+interval '72 hours'
 and ((q.product_id is null and q.style in ('conversation','education','interaction') and q.content_kind='text' and q.affiliate_url='' and cardinality(q.media_paths)=0)
 or (q.product_id is not null and q.style in ('soft','direct') and q.content_kind='photo' and cardinality(q.media_paths)=1
 and exists(select 1 from public.products p where p.id=q.product_id and p.status='active' and p.deleted_at is null and p.name=q.product_name and p.affiliate_url=q.affiliate_url)))
returning q.id,q.slot,q.style,q.state;
