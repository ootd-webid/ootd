-- Independent Instagram editorial Story lifecycle. Disabled by default.
-- A story is prepared from a private, noncommercial editorial JPEG, and may
-- publish only after the exact source feed receipt is confirmed.
CREATE TABLE public.ootd_story_control(
 id boolean PRIMARY KEY DEFAULT true CHECK(id), enabled boolean NOT NULL DEFAULT false,
 enabled_since timestamptz, CHECK(enabled=(enabled_since IS NOT NULL))
);
INSERT INTO public.ootd_story_control(id) VALUES(true);
CREATE TABLE public.ootd_story_jobs(
 queue_id uuid PRIMARY KEY REFERENCES public.ootd_social_queue(id) ON DELETE CASCADE,
 draft_revision bigint NOT NULL, slot timestamptz NOT NULL,
 state text NOT NULL DEFAULT 'rendering' CHECK(state IN ('rendering','ready','preparing','sending','published','failed','uncertain','cancelled')),
 render_lease uuid, render_until timestamptz, render_attempts int NOT NULL DEFAULT 0 CHECK(render_attempts BETWEEN 0 AND 5),
 asset_path text, ticket uuid UNIQUE, dispatched_at timestamptz, attempts int NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 3),
 remote_id text CHECK(remote_id IS NULL OR remote_id~'^[0-9]{1,100}$'),
 published_at timestamptz,error_code text,updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK(asset_path IS NULL OR asset_path~'^[a-f0-9-]{36}/[a-f0-9-]{36}\.jpg$'),
 CHECK(state<>'published' OR (remote_id IS NOT NULL AND published_at IS NOT NULL))
);
ALTER TABLE public.ootd_story_control ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ootd_story_jobs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ootd_story_control,public.ootd_story_jobs FROM public,anon,authenticated,service_role;
GRANT SELECT,UPDATE ON public.ootd_story_control TO service_role;
GRANT SELECT,INSERT,UPDATE ON public.ootd_story_jobs TO service_role;
CREATE INDEX ootd_story_work ON public.ootd_story_jobs(state,slot);
INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types) VALUES('ootd-story-media','ootd-story-media',false,2097152,ARRAY['image/jpeg']);
CREATE FUNCTION ootd_private.story_source_current(j public.ootd_story_jobs,confirmed boolean)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM public.ootd_story_control c JOIN public.ootd_social_queue q ON q.id=j.queue_id
 JOIN public.ootd_instagram_editorial_settings e ON e.id AND e.enabled
 JOIN public.ootd_instagram_editorial_jobs x ON x.queue_id=q.id AND x.state='ready' AND x.slot=q.slot
 WHERE c.id AND c.enabled AND j.slot>=c.enabled_since AND q.revision=j.draft_revision AND q.slot=j.slot AND q.slot>now()-interval '12 hours'
 AND q.editorial AND q.platform='instagram_feed' AND q.content_kind='photo' AND q.product_id IS NULL AND q.affiliate_url=''
 AND q.archived_at IS NULL AND q.state='draft' AND to_char(q.slot AT TIME ZONE 'Asia/Jakarta','HH24:MI')=any(e.times)
 AND cardinality(q.media_paths)=1 AND q.media_paths[1]=q.id::text||'.jpg'
 AND (NOT confirmed OR EXISTS(SELECT 1 FROM public.ootd_social_publications p WHERE p.queue_id=q.id AND p.draft_revision=q.revision AND p.platform=q.platform AND p.state='published' AND p.remote_id~'^[0-9]{1,100}$' AND p.published_at>=c.enabled_since)))
$$;
REVOKE ALL ON FUNCTION ootd_private.story_source_current(public.ootd_story_jobs,boolean) FROM public,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION ootd_private.story_source_current(public.ootd_story_jobs,boolean) TO service_role;
CREATE FUNCTION public.ootd_story_render_claim() RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE j public.ootd_story_jobs%rowtype;t uuid;
BEGIN
 SELECT s.* INTO j FROM public.ootd_story_jobs s WHERE s.state='rendering' AND s.render_attempts<5 AND (s.render_until IS NULL OR s.render_until<now())
 AND ootd_private.story_source_current(s,false) AND EXISTS(SELECT 1 FROM storage.objects o WHERE o.bucket_id='ootd-instagram-editorial' AND o.name=s.queue_id::text||'.jpg')
 ORDER BY s.slot LIMIT 1 FOR UPDATE SKIP LOCKED;
 IF NOT FOUND THEN RETURN NULL;END IF;
 t:=gen_random_uuid();
 UPDATE public.ootd_story_jobs SET render_lease=t,render_until=now()+interval '10 minutes',render_attempts=render_attempts+1,updated_at=now() WHERE queue_id=j.queue_id;
 RETURN jsonb_build_object('id',j.queue_id,'lease',t,'source',j.queue_id::text||'.jpg');
END $$;
CREATE FUNCTION public.ootd_story_render_allowed(target uuid,claim uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM public.ootd_story_jobs j WHERE j.queue_id=target AND j.render_lease=claim AND j.render_until>now() AND j.state='rendering' AND ootd_private.story_source_current(j,false))
$$;
CREATE FUNCTION public.ootd_story_render_finish(target uuid,claim uuid) RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE path text:=target::text||'/'||claim::text||'.jpg';
BEGIN
 UPDATE public.ootd_story_jobs j SET state='ready',asset_path=path,render_until=NULL,updated_at=now()
 WHERE j.queue_id=target AND j.render_lease=claim AND j.render_until>now() AND j.state='rendering' AND ootd_private.story_source_current(j,false)
 AND EXISTS(SELECT 1 FROM storage.objects o WHERE o.bucket_id='ootd-story-media' AND o.name=path);
 RETURN FOUND;
END $$;
CREATE FUNCTION public.ootd_story_publish_claim(run_ticket uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE j public.ootd_story_jobs%rowtype;
BEGIN
 UPDATE public.ootd_story_jobs s SET state='preparing',attempts=attempts+1,updated_at=now()
 WHERE ticket=run_ticket AND state='ready' AND attempts<3 AND dispatched_at>now()-interval '3 minutes'
 AND ootd_private.story_source_current(s,true) AND EXISTS(SELECT 1 FROM storage.objects o WHERE o.bucket_id='ootd-story-media' AND o.name=s.asset_path) RETURNING * INTO j;
 IF NOT FOUND THEN RETURN NULL;END IF;
 RETURN jsonb_build_object('id',j.queue_id,'asset_path',j.asset_path);
END $$;
CREATE FUNCTION public.ootd_story_publish_begin(run_ticket uuid) RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
BEGIN
 UPDATE public.ootd_story_jobs s SET state='sending',updated_at=now() WHERE ticket=run_ticket AND state='preparing' AND ootd_private.story_source_current(s,true);
 RETURN FOUND;
END $$;
CREATE FUNCTION public.ootd_story_publish_finish(run_ticket uuid,outcome text,meta_id text DEFAULT NULL,reason text DEFAULT NULL) RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
BEGIN
 IF (reason IS NOT NULL AND reason!~'^[a-z0-9_]{1,80}$') OR (outcome='published' AND (meta_id IS NULL OR meta_id!~'^[0-9]{1,100}$')) OR (outcome<>'published' AND meta_id IS NOT NULL) THEN RETURN false;END IF;
 UPDATE public.ootd_story_jobs SET state=CASE WHEN outcome='retry' AND attempts<3 THEN 'ready' WHEN outcome='retry' THEN 'failed' ELSE outcome END,
 remote_id=meta_id,published_at=CASE WHEN outcome='published' THEN now() ELSE NULL END,error_code=reason,updated_at=now(),dispatched_at=CASE WHEN outcome='retry' THEN NULL ELSE dispatched_at END,ticket=CASE WHEN outcome='retry' THEN NULL ELSE ticket END
 WHERE ticket=run_ticket AND ((state='preparing' AND outcome IN ('retry','failed')) OR (state='sending' AND outcome IN ('published','uncertain')));
 RETURN FOUND;
END $$;
CREATE FUNCTION public.ootd_story_tick() RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE j public.ootd_story_jobs%rowtype;req bigint;
BEGIN
 IF NOT pg_try_advisory_xact_lock(704481131::bigint) THEN RETURN NULL;END IF;
 UPDATE public.ootd_story_jobs SET state='uncertain',error_code='story_send_unknown',updated_at=now() WHERE state='sending' AND updated_at<now()-interval '5 minutes';
 UPDATE public.ootd_story_jobs SET state=CASE WHEN attempts<3 THEN 'ready' ELSE 'failed' END,error_code='story_prepare_timeout',ticket=NULL,dispatched_at=NULL,updated_at=now() WHERE state='preparing' AND updated_at<now()-interval '5 minutes';
 UPDATE public.ootd_story_jobs s SET state='cancelled',error_code='story_source_unavailable',updated_at=now() WHERE state IN ('rendering','ready') AND NOT ootd_private.story_source_current(s,false);
 UPDATE public.ootd_story_jobs SET state='failed',error_code='story_render_exhausted',updated_at=now() WHERE state='rendering' AND render_attempts>=5 AND render_until<now();
 IF NOT EXISTS(SELECT 1 FROM public.ootd_story_control WHERE id AND enabled) THEN RETURN NULL;END IF;
 INSERT INTO public.ootd_story_jobs(queue_id,draft_revision,slot)
 SELECT q.id,q.revision,q.slot FROM public.ootd_social_queue q JOIN public.ootd_story_control c ON c.id AND c.enabled
 JOIN public.ootd_instagram_editorial_settings e ON e.id AND e.enabled
 JOIN public.ootd_instagram_editorial_jobs x ON x.queue_id=q.id AND x.state='ready' AND x.slot=q.slot
 WHERE q.editorial AND q.platform='instagram_feed' AND q.content_kind='photo' AND q.product_id IS NULL AND q.affiliate_url='' AND q.state='draft' AND q.archived_at IS NULL
 AND q.slot>=c.enabled_since AND q.slot>now()-interval '12 hours' AND q.slot<now()+interval '72 hours'
 AND to_char(q.slot AT TIME ZONE 'Asia/Jakarta','HH24:MI')=any(e.times)
 ON CONFLICT DO NOTHING;
 SELECT s.* INTO j FROM public.ootd_story_jobs s WHERE state='ready' AND attempts<3 AND (dispatched_at IS NULL OR dispatched_at<now()-interval '3 minutes')
 AND ootd_private.story_source_current(s,true) AND EXISTS(SELECT 1 FROM storage.objects o WHERE o.bucket_id='ootd-story-media' AND o.name=s.asset_path)
 ORDER BY s.slot LIMIT 1 FOR UPDATE SKIP LOCKED;
 IF NOT FOUND THEN RETURN NULL;END IF;
 UPDATE public.ootd_story_jobs SET ticket=gen_random_uuid(),dispatched_at=now(),updated_at=now() WHERE queue_id=j.queue_id RETURNING * INTO j;
 SELECT net.http_post(url:='https://iwpnvfoyjxhgaiegnaza.supabase.co/functions/v1/ootd-social',
 headers:=jsonb_build_object('Content-Type','application/json','x-ootd-story-ticket',j.ticket::text),body:='{"action":"publish_story"}'::jsonb,timeout_milliseconds:=90000) INTO req;
 RETURN req;
END $$;
REVOKE ALL ON FUNCTION public.ootd_story_render_claim(),public.ootd_story_render_allowed(uuid,uuid),public.ootd_story_render_finish(uuid,uuid),public.ootd_story_publish_claim(uuid),public.ootd_story_publish_begin(uuid),public.ootd_story_publish_finish(uuid,text,text,text),public.ootd_story_tick() FROM public,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ootd_story_render_claim(),public.ootd_story_render_allowed(uuid,uuid),public.ootd_story_render_finish(uuid,uuid),public.ootd_story_publish_claim(uuid),public.ootd_story_publish_begin(uuid),public.ootd_story_publish_finish(uuid,text,text,text) TO service_role;
SELECT cron.schedule('ootd-story','* * * * *','select public.ootd_story_tick()');

-- Only derived assets are eligible for cleanup. Never delete the feed image.
CREATE FUNCTION public.ootd_story_cleanup_paths() RETURNS text[] LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT coalesce(array_agg(name),'{}'::text[]) FROM (
 SELECT o.name FROM storage.objects o WHERE o.bucket_id='ootd-story-media' AND o.updated_at<now()-interval '7 days'
 AND o.name~'^[a-f0-9-]{36}/[a-f0-9-]{36}\.jpg$'
 AND NOT EXISTS(SELECT 1 FROM public.ootd_story_jobs j WHERE j.asset_path=o.name AND j.state IN ('rendering','ready','preparing','sending'))
 ORDER BY o.updated_at,o.name LIMIT 100
 ) eligible
$$;
REVOKE ALL ON FUNCTION public.ootd_story_cleanup_paths() FROM public,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ootd_story_cleanup_paths() TO service_role;
