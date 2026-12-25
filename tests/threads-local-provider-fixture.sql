-- Run inside rollback-only CI transaction after the existing Threads fixtures.
-- The production Groq migration has other prerequisites not needed by this test.
do $fixture$
declare def text:=pg_get_functiondef('public.ootd_threads_generation_finish(uuid,text,text,text,text)'::regprocedure);
begin
 if strpos(def,'''openai'',''gemini'',''groq''')=0 then
  if strpos(def,'''openai'',''gemini''')=0 then raise exception 'Unexpected fixture provider guard';end if;
  execute replace(def,'''openai'',''gemini''','''openai'',''gemini'',''groq''');
 end if;
end $fixture$;
