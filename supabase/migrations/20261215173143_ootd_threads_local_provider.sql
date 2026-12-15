-- Staged schema change; apply as a single migration only after passing CI.
-- No updates to existing queue records, schedules, claims or publication receipts.
do $migration$
declare def text; original text; guard text;
begin
 select pg_get_functiondef('public.ootd_threads_generation_finish(uuid,text,text,text,text)'::regprocedure) into strict def;
 original:=def;
 if strpos(def,'''openai'',''gemini'',''groq''')=0 or strpos(def,'if j.style in (''soft'',''direct'') then')=0 then
  raise exception 'Unexpected Threads generation finish contract';
 end if;
 guard:=$guard$if ai_provider='template' then
  if j.source<>'auto' or j.publish_attempts<>0 or j.remote_id is not null or j.video_container_id is not null or j.video_container_fingerprint is not null or j.content_kind not in ('photo','text') then return false;end if;
  if j.product_id is not null and not exists(select 1 from public.products p where p.id=j.product_id and p.status='active' and p.deleted_at is null and p.affiliate_url=j.affiliate_url and p.name=j.product_name) then return false;end if;
  if j.style in ('soft','direct') and (j.content_kind<>'photo' or cardinality(j.media_paths)<>1) then return false;end if;
 end if;
 if j.style in ('soft','direct') then$guard$;
 def:=replace(def,'''openai'',''gemini'',''groq''','''openai'',''gemini'',''groq'',''template''');
 def:=replace(def,'if j.style in (''soft'',''direct'') then',guard);
 if def=original then raise exception 'Threads template guard not installed';end if;
 execute def;
 alter table public.ootd_threads_queue drop constraint ootd_threads_queue_provider_check,
 add constraint ootd_threads_queue_provider_check check(provider in ('openai','gemini','groq','template'));
end $migration$;
