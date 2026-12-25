import {createClient} from 'npm:@supabase/supabase-js@2.89.0';
import {createRemoteJWKSet,jwtVerify} from 'npm:jose@6.1.3';
import {trustedSeoWorkflow,validReport,audience} from './policy.ts';
const env=(k:string)=>Deno.env.get(k)||'';
const named=(k:string)=>{try{return JSON.parse(env(k)).default||'';}catch{return '';}};
const db=createClient(env('SUPABASE_URL'),named('SUPABASE_SECRET_KEYS')||env('SUPABASE_SECRET_KEY')||env('SUPABASE_SERVICE_ROLE_KEY'),{auth:{persistSession:false,autoRefreshToken:false}});
const issuer='https://token.actions.githubusercontent.com';
const keys=createRemoteJWKSet(new URL(issuer+'/.well-known/jwks'),{timeoutDuration:5000});
const response=(status:number,data:unknown)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
Deno.serve(async req=>{
 if(req.method!=='POST'||req.headers.has('origin'))return response(405,{error:'method'});
 const token=req.headers.get('authorization')?.match(/^Bearer ([A-Za-z0-9_.-]+)$/)?.[1];
 if(!token||token.length>8192)return response(401,{error:'auth'});
 try{const {payload}=await jwtVerify(token,keys,{issuer,audience,algorithms:['RS256'],requiredClaims:['exp','iat','nbf'],maxTokenAge:'10m',clockTolerance:10});if(!trustedSeoWorkflow(payload))return response(403,{error:'workflow'});}catch{return response(401,{error:'auth'});}
 const limit=240000,size=Number(req.headers.get('content-length'));if(!Number.isInteger(size)||size<2||size>limit||!req.body)return response(400,{error:'size'});
 try{
  const reader=req.body.getReader(),bytes=new Uint8Array(size);let offset=0;
  try{for(;;){const p=await reader.read();if(p.done)break;if(offset+p.value.length>size){await reader.cancel();return response(400,{error:'size'});}bytes.set(p.value,offset);offset+=p.value.length;}}finally{reader.releaseLock();}
  if(offset!==size)return response(400,{error:'size'});
  const report:unknown=JSON.parse(new TextDecoder().decode(bytes));
  if(!validReport(report))return response(400,{error:'report'});
  const now=Date.now(),day=new Date(now+7*3600000).toISOString().slice(0,10);
  const saved=await db.from('ootd_seo_monitor_reports').upsert({day,checked_at:new Date(now).toISOString(),report},{onConflict:'day'});
  if(saved.error)return response(503,{error:'save'});
  const cutoff=new Date(now+7*3600000-89*86400000).toISOString().slice(0,10);
  const clean=await db.from('ootd_seo_monitor_reports').delete().lt('day',cutoff);
  return response(200,{recorded:true,retention_ok:!clean.error});
 }catch{return response(400,{error:'invalid_request'});}
});
