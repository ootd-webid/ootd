-- Read-only provider collection, bounded to 30 days of confirmed posts.
CREATE TABLE public.ootd_meta_engagement_control(
 id boolean PRIMARY KEY DEFAULT true CHECK(id),ticket uuid UNIQUE,dispatched_at timestamptz,claimed_at timestamptz,
 connection_revision bigint,finished_at timestamptz, state text NOT NULL DEFAULT 'idle' CHECK(state IN ('idle','syncing','ready','partial','unavailable'))
);
INSERT INTO public.ootd_meta_engagement_control(id) VALUES(true);
CREATE TABLE public.ootd_meta_engagement_samples(
 queue_id uuid PRIMARY KEY REFERENCES public.ootd_social_publications(queue_id) ON DELETE CASCADE,
 remote_id text NOT NULL CHECK(remote_id~'^[0-9_]{1,100}$'),claim_ticket uuid,last_attempt_at timestamptz NOT NULL,
 observed_at timestamptz,reactions bigint CHECK(reactions>=0),comments bigint CHECK(comments>=0),
 state text NOT NULL DEFAULT 'unavailable' CHECK(state IN ('measured','partial','unavailable','permission_missing')),
 day_one_at timestamptz,day_one_reactions bigint CHECK(day_one_reactions>=0),day_one_comments bigint CHECK(day_one_comments>=0),
 CHECK(day_one_at IS NOT NULL OR (day_one_reactions IS NULL AND day_one_comments IS NULL))
);
ALTER TABLE public.ootd_meta_engagement_control ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ootd_meta_engagement_samples ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ootd_meta_engagement_control,public.ootd_meta_engagement_samples FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,UPDATE ON public.ootd_meta_engagement_control TO service_role;
GRANT SELECT,INSERT,UPDATE ON public.ootd_meta_engagement_samples TO service_role;

CREATE FUNCTION public.ootd_meta_engagement_tick() RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE t uuid;rev bigint;
BEGIN
 IF NOT pg_try_advisory_xact_lock(704481132::bigint) THEN RETURN false;END IF;
 SELECT revision INTO rev FROM public.ootd_social_connection WHERE id AND state='valid' AND (expires_at IS NULL OR expires_at>now()) AND (data_expires_at IS NULL OR data_expires_at>now());
 IF NOT FOUND THEN RETURN false;END IF;
 IF NOT EXISTS(SELECT 1 FROM public.ootd_social_publications WHERE state='published' AND published_at>now()-interval '30 days' AND remote_id~'^[0-9_]{1,100}$') THEN RETURN false;END IF;
 UPDATE public.ootd_meta_engagement_control SET ticket=gen_random_uuid(),dispatched_at=now(),claimed_at=NULL,connection_revision=rev,state='syncing'
 WHERE id AND (dispatched_at IS NULL OR dispatched_at<now()-interval '5 minutes') RETURNING ticket INTO t;
 IF NOT FOUND THEN RETURN false;END IF;
 PERFORM net.http_post(url:='https://iwpnvfoyjxhgaiegnaza.supabase.co/functions/v1/ootd-social',headers:=jsonb_build_object('Content-Type','application/json','x-ootd-meta-insights-ticket',t::text),body:='{}'::jsonb,timeout_milliseconds:=90000);
 RETURN true;
END $$;

CREATE FUNCTION public.ootd_meta_engagement_claim(run_ticket uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE rev bigint;items jsonb;
BEGIN
 UPDATE public.ootd_meta_engagement_control c SET claimed_at=now() WHERE id AND ticket=run_ticket AND claimed_at IS NULL AND dispatched_at>now()-interval '3 minutes'
 AND EXISTS(SELECT 1 FROM public.ootd_social_connection s WHERE s.id AND s.revision=c.connection_revision AND s.state='valid' AND (s.expires_at IS NULL OR s.expires_at>now()) AND (s.data_expires_at IS NULL OR s.data_expires_at>now())) RETURNING connection_revision INTO rev;
 IF NOT FOUND THEN RETURN NULL;END IF;
 WITH candidates AS (
 SELECT p.queue_id,p.remote_id FROM public.ootd_social_publications p LEFT JOIN public.ootd_meta_engagement_samples s ON s.queue_id=p.queue_id
 WHERE p.state='published' AND p.published_at>now()-interval '30 days' AND p.remote_id~'^[0-9_]{1,100}$'
 AND (s.last_attempt_at IS NULL OR s.last_attempt_at<now()-CASE WHEN p.published_at>now()-interval '28 hours' THEN interval '1 hour' ELSE interval '12 hours' END)
 ORDER BY (p.published_at BETWEEN now()-interval '28 hours' AND now()-interval '24 hours' AND s.day_one_at IS NULL) DESC,s.last_attempt_at NULLS FIRST,p.published_at DESC LIMIT 4
 ), touched AS (
 INSERT INTO public.ootd_meta_engagement_samples(queue_id,remote_id,claim_ticket,last_attempt_at) SELECT queue_id,remote_id,run_ticket,now() FROM candidates
 ON CONFLICT(queue_id) DO UPDATE SET claim_ticket=excluded.claim_ticket,last_attempt_at=excluded.last_attempt_at WHERE public.ootd_meta_engagement_samples.remote_id=excluded.remote_id
 RETURNING queue_id,remote_id
 )
 SELECT coalesce(jsonb_agg(jsonb_build_object('queue_id',p.queue_id,'remote_id',p.remote_id,'platform',p.platform,'slot',p.slot,'published_at',p.published_at)),'[]'::jsonb) INTO items FROM touched t JOIN public.ootd_social_publications p ON p.queue_id=t.queue_id AND p.remote_id=t.remote_id;
 RETURN jsonb_build_object('revision',rev,'items',items);
END $$;

CREATE FUNCTION public.ootd_meta_engagement_record(run_ticket uuid,target uuid,post_id text,p_reactions bigint,p_comments bigint,p_state text) RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
BEGIN
 IF p_state IS NULL OR p_state NOT IN ('measured','partial','unavailable','permission_missing') OR coalesce(p_reactions<0,false) OR coalesce(p_comments<0,false)
 OR (p_state='measured' AND (p_reactions IS NULL OR p_comments IS NULL))
 OR (p_state='partial' AND ((p_reactions IS NULL)=(p_comments IS NULL)))
 OR (p_state IN ('unavailable','permission_missing') AND (p_reactions IS NOT NULL OR p_comments IS NOT NULL)) THEN RETURN false;END IF;
 UPDATE public.ootd_meta_engagement_samples s SET claim_ticket=NULL,observed_at=now(),reactions=p_reactions,comments=p_comments,state=p_state,
 day_one_at=CASE WHEN s.day_one_at IS NULL AND p_state='measured' AND p.published_at BETWEEN now()-interval '28 hours' AND now()-interval '24 hours' THEN now() ELSE s.day_one_at END,
 day_one_reactions=CASE WHEN s.day_one_at IS NULL AND p_state='measured' AND p.published_at BETWEEN now()-interval '28 hours' AND now()-interval '24 hours' THEN p_reactions ELSE s.day_one_reactions END,
 day_one_comments=CASE WHEN s.day_one_at IS NULL AND p_state='measured' AND p.published_at BETWEEN now()-interval '28 hours' AND now()-interval '24 hours' THEN p_comments ELSE s.day_one_comments END
 FROM public.ootd_social_publications p,public.ootd_meta_engagement_control c,public.ootd_social_connection conn
 WHERE s.queue_id=target AND s.remote_id=post_id AND s.claim_ticket=run_ticket AND p.queue_id=s.queue_id AND p.remote_id=s.remote_id AND p.state='published'
 AND c.id AND c.ticket=run_ticket AND c.claimed_at IS NOT NULL AND c.dispatched_at>now()-interval '3 minutes' AND conn.id AND conn.revision=c.connection_revision AND conn.state='valid';
 RETURN FOUND;
END $$;

CREATE FUNCTION public.ootd_meta_engagement_finish(run_ticket uuid,outcome text) RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
BEGIN
 IF outcome IS NULL OR outcome NOT IN ('ready','partial','unavailable') THEN RETURN false;END IF;
 UPDATE public.ootd_meta_engagement_control c SET ticket=NULL,state=outcome,finished_at=now()
 WHERE id AND ticket=run_ticket AND claimed_at IS NOT NULL AND dispatched_at>now()-interval '3 minutes' AND EXISTS(SELECT 1 FROM public.ootd_social_connection s WHERE s.id AND s.revision=c.connection_revision);
 RETURN FOUND;
END $$;

CREATE FUNCTION public.ootd_meta_engagement_history(start_on date,end_on date) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE report jsonb;
BEGIN
 IF auth.uid() IS NULL OR public.ootd_team_owner() IS DISTINCT FROM true THEN RAISE EXCEPTION 'owner_required' USING errcode='42501';END IF;
 IF start_on IS NULL OR end_on IS NULL OR end_on<start_on OR end_on-start_on>89 OR end_on>(now() AT TIME ZONE 'Asia/Jakarta')::date OR start_on<(now() AT TIME ZONE 'Asia/Jakarta')::date-365 THEN RAISE EXCEPTION 'date_range_invalid';END IF;
 WITH rows AS (
 SELECT p.queue_id,p.platform,p.slot,p.published_at,q.content_kind,s.state,s.observed_at,s.reactions,s.comments,s.day_one_at,s.day_one_reactions,s.day_one_comments
 FROM public.ootd_social_publications p JOIN public.ootd_social_queue q ON q.id=p.queue_id
 LEFT JOIN public.ootd_meta_engagement_samples s ON s.queue_id=p.queue_id AND s.remote_id=p.remote_id
 WHERE p.state='published' AND p.slot>=start_on::timestamp AT TIME ZONE 'Asia/Jakarta' AND p.slot<(end_on+1)::timestamp AT TIME ZONE 'Asia/Jakarta'
 ), totals AS (
 SELECT split_part(platform,'_',1) AS channel,count(*) AS published,count(observed_at) AS observed,count(day_one_at) AS comparable FROM rows GROUP BY 1
 ), groups AS (
 SELECT split_part(platform,'_',1) AS channel,content_kind,extract(hour FROM slot AT TIME ZONE 'Asia/Jakarta')::int AS hour,count(*) AS samples,round(avg(day_one_reactions+day_one_comments),2) AS mean_interactions
 FROM rows WHERE day_one_at IS NOT NULL GROUP BY 1,2,3 HAVING count(*)>=5
 )
 SELECT jsonb_build_object('as_of',now(),'sync',(SELECT jsonb_build_object('state',state,'finished_at',finished_at) FROM public.ootd_meta_engagement_control WHERE id),
 'coverage',coalesce((SELECT jsonb_agg(to_jsonb(t) ORDER BY channel) FROM totals t),'[]'::jsonb),'groups',coalesce((SELECT jsonb_agg(to_jsonb(g) ORDER BY channel,content_kind,hour) FROM groups g),'[]'::jsonb),
 'rows',coalesce((SELECT jsonb_agg(to_jsonb(r) ORDER BY slot DESC) FROM (SELECT * FROM rows ORDER BY slot DESC LIMIT 100) r),'[]'::jsonb)) INTO report;
 RETURN report;
END $$;
REVOKE ALL ON FUNCTION public.ootd_meta_engagement_tick(),public.ootd_meta_engagement_claim(uuid),public.ootd_meta_engagement_record(uuid,uuid,text,bigint,bigint,text),public.ootd_meta_engagement_finish(uuid,text),public.ootd_meta_engagement_history(date,date) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ootd_meta_engagement_claim(uuid),public.ootd_meta_engagement_record(uuid,uuid,text,bigint,bigint,text),public.ootd_meta_engagement_finish(uuid,text) TO service_role;
GRANT EXECUTE ON FUNCTION public.ootd_meta_engagement_history(date,date) TO authenticated;
SELECT cron.schedule('ootd-meta-engagement','7,37 * * * *','select public.ootd_meta_engagement_tick()');
