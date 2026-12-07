-- Separate link receipt from existing hashtag/legacy comment receipt.
ALTER TABLE public.ootd_social_publications
 ADD COLUMN link_comment_state text NOT NULL DEFAULT 'none' CHECK (link_comment_state IN ('none','pending','published','failed','uncertain')),
 ADD COLUMN link_comment_id text CHECK (link_comment_id IS NULL OR link_comment_id ~ '^[0-9_]{1,100}$'),
 ADD COLUMN link_comment_updated_at timestamptz;
CREATE FUNCTION public.ootd_social_publish_link_comment(run_ticket uuid,outcome text,meta_id text DEFAULT NULL)
RETURNS boolean LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF (outcome='published' AND (meta_id IS NULL OR meta_id !~ '^[0-9_]{1,100}$')) OR (outcome<>'published' AND meta_id IS NOT NULL) THEN RETURN false; END IF;
 UPDATE public.ootd_social_publications p SET link_comment_state=outcome,link_comment_id=meta_id,link_comment_updated_at=now()
 WHERE p.ticket=run_ticket AND p.state='published' AND p.platform='facebook_reels' AND p.remote_id ~ '^[0-9_]{1,100}$'
 AND ((p.link_comment_state='none' AND p.comment_state='none' AND outcome='pending' AND EXISTS (
 SELECT 1 FROM public.ootd_social_queue q WHERE q.id=p.queue_id AND q.revision=p.draft_revision AND q.platform='facebook_reels' AND q.affiliate_url ~ '^https://' AND q.caption ~* '#afiliasi'))
 OR (p.link_comment_state='pending' AND outcome IN ('published','failed','uncertain')));
 RETURN FOUND;
END $$;
REVOKE ALL ON FUNCTION public.ootd_social_publish_link_comment(uuid,text,text) FROM public,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ootd_social_publish_link_comment(uuid,text,text) TO service_role;
CREATE OR REPLACE FUNCTION public.ootd_social_publish_tick()
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare j public.ootd_social_publications%rowtype; req bigint;
begin
 if not pg_try_advisory_xact_lock(704481122::bigint) then return null;end if;
 -- A lost response after the public request is never automatically replayed.
 update public.ootd_social_publications set state='uncertain',error_code='send_outcome_unknown',updated_at=now()
 where (state='sending' and updated_at<now()-interval '5 minutes') or (state='submitted' and slot<now()-interval '24 hours');
 update public.ootd_social_publications set state=case when attempts<3 then 'retry' else 'failed' end,
 error_code='prepare_timeout',next_attempt_at=now(),updated_at=now(),ticket=gen_random_uuid(),dispatched_at=null
 where state='preparing' and updated_at<now()-interval '5 minutes';
 update public.ootd_social_publications set state='failed',error_code='window_expired',updated_at=now()
 where state in ('queued','retry') and slot<=now()-interval '15 minutes';
 update public.ootd_social_publications set comment_state='uncertain',updated_at=now()
 where comment_state='pending' and updated_at<now()-interval '5 minutes';
 update public.ootd_social_publications set link_comment_state='uncertain',link_comment_updated_at=now() where link_comment_state='pending' and link_comment_updated_at<now()-interval '5 minutes';
 insert into public.ootd_social_publications(queue_id,platform,slot,draft_revision)
 select q.id,q.platform,q.slot,q.revision from public.ootd_social_queue q
 where q.state='draft' and q.slot<=now() and q.slot>now()-interval '15 minutes'
 and ootd_private.social_publication_eligible(q) on conflict do nothing;
 -- Submitted Facebook Reels are polled read-only; a lost status response cannot republish.
 select p.* into j from public.ootd_social_publications p
 left join public.ootd_social_queue q on q.id=p.queue_id
 where ((p.state in ('queued','retry') and p.attempts<3 and q.revision=p.draft_revision
    and ootd_private.social_publication_eligible(q))
   or (p.state='submitted' and p.remote_id is not null))
 and p.next_attempt_at<=now() and (p.dispatched_at is null or p.dispatched_at<now()-interval '3 minutes')
 order by p.slot,p.queue_id limit 1 for update of p skip locked;
 if not found then return null;end if;
 update public.ootd_social_publications set ticket=gen_random_uuid(),dispatched_at=now()
 where queue_id=j.queue_id returning * into j;
 select net.http_post(url:='https://iwpnvfoyjxhgaiegnaza.supabase.co/functions/v1/ootd-social',
 headers:=jsonb_build_object('Content-Type','application/json','x-ootd-publish-ticket',j.ticket::text),
 body:='{"action":"publish_scheduled"}'::jsonb,timeout_milliseconds:=120000) into req;
 return req;
end $function$;
