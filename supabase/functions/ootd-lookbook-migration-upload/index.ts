// Retired one-off upload endpoint. No credentials, storage writes or external calls.
Deno.serve(()=>new Response(JSON.stringify({error:'migration_completed_disabled'}),{status:410,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}}));
