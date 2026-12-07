-- Share the existing private editorial JPEG renderer without exposing a new endpoint.
ALTER TABLE public.ootd_facebook_editorial_jobs
 ADD COLUMN render_lease uuid,
 ADD COLUMN render_until timestamptz,
 ADD COLUMN render_attempts integer NOT NULL DEFAULT 0 CHECK (render_attempts BETWEEN 0 AND 5);
ALTER TABLE public.ootd_social_queue DROP CONSTRAINT facebook_editorial_payload;
ALTER TABLE public.ootd_social_queue ADD CONSTRAINT facebook_editorial_payload CHECK (NOT editorial OR (
 product_id IS NULL AND affiliate_url='' AND cardinality(comment_hashtags)=0
 AND length(caption) BETWEEN 60 AND 600 AND caption !~* '(https?://|www\\.|#)'
 AND ((platform='facebook_text' AND content_kind='text' AND cardinality(media_paths)=0)
 OR (platform IN ('instagram_feed','facebook_feed') AND content_kind='photo' AND cardinality(media_paths)=1 AND media_paths[1]=id::text||'.jpg'))));
CREATE OR REPLACE FUNCTION public.ootd_facebook_editorial_finish(run_ticket uuid, body text, ai_provider text, reason text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare j public.ootd_facebook_editorial_jobs%rowtype; cfg public.ootd_social_settings%rowtype; qid uuid; photo_slot boolean;
begin
 perform pg_advisory_xact_lock(704481122::bigint);
 select * into j from public.ootd_facebook_editorial_jobs where ticket=run_ticket and state='generating' and claimed_at is not null for update;
 if not found then return false;end if;
 if body is null then update public.ootd_facebook_editorial_jobs set state=case when attempts>=2 then 'failed' else 'generating' end,error_code=coalesce(reason,'generation_failed') where slot=j.slot;return true;end if;
 if ai_provider is null or ai_provider not in ('openai','gemini','template') or length(body) not between 60 and 600 or body~*'(https?://|www\.|#)' or j.slot<=now() or not exists(select 1 from public.ootd_facebook_editorial_settings e where e.id and e.enabled and to_char(j.slot at time zone 'Asia/Jakarta','HH24:MI')=any(e.times)) then return false;end if;
 select * into cfg from public.ootd_social_settings where id;
 if not cfg.enabled or exists(select 1 from ootd_private.social_calendar_slots(cfg,j.slot at time zone 'Asia/Jakarta') r where r->>'channel'='facebook') or exists(select 1 from public.ootd_social_queue q where q.platform like 'facebook_%' and q.slot=j.slot) then update public.ootd_facebook_editorial_jobs set state='cancelled',error_code='slot_conflict' where slot=j.slot;return false;end if;
 if exists(select 1 from public.ootd_social_queue q where q.editorial and lower(regexp_replace(q.caption,'[[:space:]]+',' ','g'))=lower(regexp_replace(body,'[[:space:]]+',' ','g'))) or exists(select 1 from public.ootd_threads_queue q where lower(regexp_replace(q.caption,'[[:space:]]+',' ','g'))=lower(regexp_replace(body,'[[:space:]]+',' ','g'))) then update public.ootd_facebook_editorial_jobs set state=case when attempts>=2 then 'failed' else 'generating' end,error_code='duplicate_caption' where slot=j.slot;return false;end if;
 select cardinality(e.times)=3 and to_char(j.slot at time zone 'Asia/Jakarta','HH24:MI')=e.times[3] into photo_slot from public.ootd_facebook_editorial_settings e where e.id;
 qid:=gen_random_uuid();
 if photo_slot then
  insert into public.ootd_social_queue(id,platform,slot,product_name,caption,affiliate_url,content_kind,editorial,edited_at,media_paths) values(qid,'facebook_feed',j.slot,'Facebook Editorial OOTD',body,'','photo',true,now(),array[qid::text||'.jpg']);
 else
  insert into public.ootd_social_queue(id,platform,slot,product_name,caption,affiliate_url,content_kind,editorial,edited_at) values(qid,'facebook_text',j.slot,'Branding OOTD',body,'','text',true,now());
 end if;
 update public.ootd_facebook_editorial_jobs set queue_id=qid,state='ready',provider=ai_provider,error_code=null,ticket=null where slot=j.slot;
 return true;
end $function$;

CREATE OR REPLACE FUNCTION ootd_private.social_publication_eligible(q ootd_social_queue)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare cfg public.ootd_social_settings%rowtype; since timestamptz;
begin
 select enabled_since into since from public.ootd_social_publish_control where id;
 select * into cfg from public.ootd_social_settings where id;
 return coalesce(since is not null and cfg.enabled and q.slot>=since and q.slot<=now()
  and q.slot>now()-interval '15 minutes' and q.state='draft' and q.archived_at is null
  and (case when q.editorial and q.platform='instagram_feed' then exists(select 1 from public.ootd_instagram_editorial_settings e join public.ootd_instagram_editorial_jobs j on j.queue_id=q.id where e.id and e.enabled and j.state='ready' and q.slot=j.slot and q.slot>=e.enabled_since and to_char(q.slot at time zone 'Asia/Jakarta','HH24:MI')=any(e.times) and not exists(select 1 from ootd_private.social_calendar_slots(cfg,q.slot at time zone 'Asia/Jakarta') r where r->>'channel'='instagram')) when q.editorial then exists(select 1 from public.ootd_facebook_editorial_settings e join public.ootd_facebook_editorial_jobs j on j.queue_id=q.id where e.id and e.enabled and j.state='ready' and q.slot=j.slot and q.slot>=e.enabled_since and to_char(q.slot at time zone 'Asia/Jakarta','HH24:MI')=any(e.times) and not exists(select 1 from ootd_private.social_calendar_slots(cfg,q.slot at time zone 'Asia/Jakarta') r where r->>'channel'='facebook')) else ootd_private.social_draft_matches(cfg,q) end)
  and exists(select 1 from public.ootd_social_connection c where c.id and c.state='valid'
    and (c.expires_at is null or c.expires_at>now()) and (c.data_expires_at is null or c.data_expires_at>now()))
  and (case when q.editorial and q.platform='instagram_feed' then q.content_kind='photo' and q.product_id is null and q.affiliate_url='' and cardinality(q.media_paths)=1 and q.media_paths[1]=q.id::text||'.jpg' and cardinality(q.comment_hashtags)=0 and length(q.caption) between 60 and 600 and q.caption!~*'(https?://|www\.|#)' and exists(select 1 from storage.objects o where o.bucket_id='ootd-instagram-editorial' and o.name=q.id::text||'.jpg') when q.editorial and q.platform='facebook_feed' then q.content_kind='photo' and q.product_id is null and q.affiliate_url='' and cardinality(q.media_paths)=1 and q.media_paths[1]=q.id::text||'.jpg' and cardinality(q.comment_hashtags)=0 and length(q.caption) between 60 and 600 and q.caption!~*'(https?://|www\\.|#)' and exists(select 1 from storage.objects o where o.bucket_id='ootd-instagram-editorial' and o.name=q.id::text||'.jpg') and exists(select 1 from public.ootd_facebook_editorial_settings e where e.id and e.enabled and cardinality(e.times)=3 and to_char(q.slot at time zone 'Asia/Jakarta','HH24:MI')=e.times[3]) when q.editorial then q.platform='facebook_text' and q.content_kind='text' and q.product_id is null and q.affiliate_url='' and cardinality(q.media_paths)=0 and cardinality(q.comment_hashtags)=0 and length(q.caption) between 60 and 600 and q.caption!~*'(https?://|www\.|#)' else exists(select 1 from public.products p where p.id=q.product_id and p.status='active' and p.deleted_at is null and p.affiliate_url=q.affiliate_url) end),false);
end $function$;

CREATE OR REPLACE FUNCTION public.ootd_instagram_editorial_render_claim()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare j public.ootd_instagram_editorial_jobs%rowtype; fb public.ootd_facebook_editorial_jobs%rowtype; q public.ootd_social_queue%rowtype; t uuid;
begin
 select x.* into j from public.ootd_instagram_editorial_jobs x join public.ootd_social_queue sq on sq.id=x.queue_id join public.ootd_instagram_editorial_settings e on e.id
 where e.enabled and x.state='ready' and sq.state='draft' and sq.archived_at is null and sq.slot>now() and x.render_attempts<5 and (x.render_until is null or x.render_until<now())
 and not exists(select 1 from storage.objects o where o.bucket_id='ootd-instagram-editorial' and o.name=sq.id::text||'.jpg')
 order by x.slot limit 1 for update of x skip locked;
 if not found then
  select x.* into fb from public.ootd_facebook_editorial_jobs x join public.ootd_social_queue sq on sq.id=x.queue_id join public.ootd_facebook_editorial_settings e on e.id
  where e.enabled and cardinality(e.times)=3 and to_char(x.slot at time zone 'Asia/Jakarta','HH24:MI')=e.times[3] and x.state='ready' and sq.editorial and sq.platform='facebook_feed' and sq.content_kind='photo' and sq.state='draft' and sq.archived_at is null and sq.slot>now() and x.render_attempts<5 and (x.render_until is null or x.render_until<now())
  and not exists(select 1 from storage.objects o where o.bucket_id='ootd-instagram-editorial' and o.name=sq.id::text||'.jpg')
  order by x.slot limit 1 for update of x skip locked;
  if not found then return null;end if;
  select * into q from public.ootd_social_queue where id=fb.queue_id;
  t:=gen_random_uuid();
  update public.ootd_facebook_editorial_jobs set render_lease=t,render_until=now()+interval '10 minutes',render_attempts=render_attempts+1 where slot=fb.slot;
  return jsonb_build_object('id',q.id,'lease',t,'caption',q.caption,'style',fb.style);
 end if;
 select * into q from public.ootd_social_queue where id=j.queue_id;
 t:=gen_random_uuid();
 update public.ootd_instagram_editorial_jobs set render_lease=t,render_until=now()+interval '10 minutes',render_attempts=render_attempts+1 where slot=j.slot;
 return jsonb_build_object('id',q.id,'lease',t,'caption',q.caption,'style',j.style);
end $function$;

CREATE OR REPLACE FUNCTION public.ootd_instagram_editorial_render_allowed(target uuid, claim uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select exists(select 1 from public.ootd_instagram_editorial_jobs j join public.ootd_social_queue q on q.id=j.queue_id join public.ootd_instagram_editorial_settings e on e.id
 where q.id=target and j.render_lease=claim and j.render_until>now() and j.state='ready' and q.state='draft' and q.archived_at is null and q.slot>now() and e.enabled)
 or exists(select 1 from public.ootd_facebook_editorial_jobs j join public.ootd_social_queue q on q.id=j.queue_id join public.ootd_facebook_editorial_settings e on e.id
 where q.id=target and j.render_lease=claim and j.render_until>now() and j.state='ready' and q.editorial and q.platform='facebook_feed' and q.content_kind='photo' and q.state='draft' and q.archived_at is null and q.slot>now() and e.enabled and cardinality(e.times)=3 and to_char(j.slot at time zone 'Asia/Jakarta','HH24:MI')=e.times[3])
$function$;
