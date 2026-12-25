CREATE FUNCTION public.ootd_story_cleanup_confirmed_paths()
RETURNS text[]
LANGUAGE sql STABLE SECURITY INVOKER SET search_path TO ''
AS $$
 SELECT coalesce(array_agg(name),'{}'::text[]) FROM (
  SELECT o.name FROM storage.objects o
  WHERE o.bucket_id='ootd-story-media'
    AND o.updated_at<now()-interval '48 hours'
    AND o.name~'^[a-f0-9-]{36}/[a-f0-9-]{36}[.](jpg|mp4)$'
    AND EXISTS(SELECT 1 FROM public.ootd_story_jobs j WHERE j.asset_path=o.name AND j.queue_id::text=split_part(o.name,'/',1))
    AND NOT EXISTS(SELECT 1 FROM public.ootd_story_jobs j WHERE j.asset_path=o.name AND NOT coalesce(
      j.state='published' AND j.remote_id~'^[0-9_]{1,100}$'
      AND j.published_at<now()-interval '48 hours' AND j.updated_at<now()-interval '48 hours'
      AND (j.render_until IS NULL OR j.render_until<now())
      AND j.queue_id::text=split_part(o.name,'/',1),false))
  ORDER BY o.updated_at,o.name LIMIT 50
 ) eligible
$$;
REVOKE ALL ON FUNCTION public.ootd_story_cleanup_confirmed_paths() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ootd_story_cleanup_confirmed_paths() TO service_role;
