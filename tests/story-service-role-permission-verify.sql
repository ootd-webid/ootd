-- Read-only regression; run as authorized database operator.
begin read only;
set local role service_role;
select count(*) filter (where ootd_private.story_source_current(s,false)) as eligible
from public.ootd_story_jobs s where state='rendering';
reset role;
select has_function_privilege('service_role','ootd_private.story_asset_matches_source(public.ootd_story_jobs)','execute') as service_execute,
       not has_function_privilege('anon','ootd_private.story_asset_matches_source(public.ootd_story_jobs)','execute') as anon_denied,
       not has_function_privilege('authenticated','ootd_private.story_asset_matches_source(public.ootd_story_jobs)','execute') as authenticated_denied;
rollback;
