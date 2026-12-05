CREATE OR REPLACE FUNCTION public.ootd_instagram_editorial_render_claim()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare j public.ootd_instagram_editorial_jobs%rowtype; q public.ootd_social_queue%rowtype; t uuid;
begin
 select x.* into j from public.ootd_instagram_editorial_jobs x join public.ootd_social_queue sq on sq.id=x.queue_id join public.ootd_instagram_editorial_settings e on e.id
 where e.enabled and x.state='ready' and sq.state='draft' and sq.archived_at is null and sq.slot>now() and x.render_attempts<5 and (x.render_until is null or x.render_until<now())
 and not exists(select 1 from storage.objects o where o.bucket_id='ootd-instagram-editorial' and o.name=sq.id::text||'.jpg')
 order by x.slot limit 1 for update of x skip locked;
 if not found then return null;end if;
 select * into q from public.ootd_social_queue where id=j.queue_id;
 t:=gen_random_uuid();
 update public.ootd_instagram_editorial_jobs set render_lease=t,render_until=now()+interval '10 minutes',render_attempts=render_attempts+1 where slot=j.slot;
 return jsonb_build_object('id',q.id,'lease',t,'caption',q.caption,'style',j.style);
end $function$
;
;
