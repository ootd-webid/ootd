-- Read-only, service-only selection. Never modify a receipt or an original.
CREATE FUNCTION public.ootd_story_cleanup_superseded_paths()
RETURNS text[]
LANGUAGE sql STABLE SECURITY INVOKER SET search_path TO ''
AS $$
 SELECT coalesce(array_agg(name),'{}'::text[]) FROM (
  SELECT o.name FROM storage.objects o
  JOIN public.ootd_story_jobs j ON j.queue_id::text=split_part(o.name,'/',1)
  JOIN public.ootd_social_publications p ON p.queue_id=j.queue_id
  WHERE o.bucket_id='ootd-story-media'
    AND o.updated_at<now()-interval '48 hours'
    AND o.name~'^[a-f0-9-]{36}/[a-f0-9-]{36}[.](jpg|mp4)$'
    AND j.state='published' AND j.remote_id~'^[0-9_]{1,100}$'
    AND j.published_at<now()-interval '48 hours'
    AND j.updated_at<now()-interval '48 hours'
    AND (j.render_until IS NULL OR j.render_until<now())
    AND p.state='published' AND p.remote_id~'^[0-9_]{1,100}$'
    AND p.published_at<now()-interval '48 hours'
    AND p.draft_revision=j.draft_revision
    AND j.asset_path~('^'||j.queue_id::text||'/[a-f0-9-]{36}[.](jpg|mp4)$')
    AND NOT EXISTS(SELECT 1 FROM public.ootd_story_jobs s WHERE s.asset_path=o.name)
    AND NOT EXISTS(SELECT 1 FROM public.ootd_draft_refresh_jobs r
       WHERE r.story_path=o.name OR (r.target=j.queue_id AND r.state IN ('queued','generating','candidate')))
  ORDER BY o.updated_at,o.name LIMIT 50
 ) eligible
$$;
REVOKE ALL ON FUNCTION public.ootd_story_cleanup_superseded_paths() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ootd_story_cleanup_superseded_paths() TO service_role;
