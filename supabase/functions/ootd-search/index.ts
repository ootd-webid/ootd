import {createClient} from 'npm:@supabase/supabase-js@2.89.0';
import {BusyError,searchHandler} from './handler.ts';
const env=(name:string)=>Deno.env.get(name)||'';
function named(name:string){try{return JSON.parse(env(name)).default||'';}catch{return '';}}
const url=env('SUPABASE_URL');
const key=named('SUPABASE_PUBLISHABLE_KEYS')||env('SUPABASE_PUBLISHABLE_KEY')||env('SUPABASE_ANON_KEY');
const secret=named('SUPABASE_SECRET_KEYS')||env('SUPABASE_SECRET_KEY')||env('SUPABASE_SERVICE_ROLE_KEY');
const gemini=['GEMINI_API_KEY','GeminiAPI OOTD','GeminiAPI_OOTD','GOOGLE_AI_API_KEY','GOOGLE_API_KEY'].map(env).find(Boolean);
if(!url||!key||!secret)throw Error('Missing runtime configuration');
const admin=createClient(url,secret,{auth:{persistSession:false,autoRefreshToken:false}});
Deno.serve(searchHandler(key,{
 async features(){
  if(!gemini)return {text:false};
  const {data,error}=await admin.rpc('ootd_search_features');
  if(error)throw error;
  return {text:data?.text===true};
 },
 async reserve(kind){
  const {data,error}=await admin.rpc('ootd_search_reserve',{request_kind:kind});
  if(error)throw error;
  return data===true;
 },
 async embed(text){
  if(!gemini)throw Error('No provider configured');
  const parts=[{text}];
  const response=await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-2:embedContent',{
   method:'POST',headers:{'x-goog-api-key':gemini,'Content-Type':'application/json'},
   body:JSON.stringify({content:{parts},output_dimensionality:768}),
   redirect:'error',signal:AbortSignal.timeout(8000),
  });
  if(response.status===429){await response.body?.cancel();throw new BusyError();}
  if(!response.ok){await response.body?.cancel();throw Error('Embedding unavailable');}
  const values=(await response.json())?.embedding?.values;
  if(!Array.isArray(values)||values.length!==768||!values.every(Number.isFinite))throw Error('Embedding invalid');
  return values;
 },
 async matches(vector,price){
  const {data,error}=await admin.rpc('ootd_search_matches',{query_vector:JSON.stringify(vector),use_photo:false,ceiling:price});
  if(error)throw error;
  return data.map((row:{product_id:string})=>row.product_id);
 },
 async claim(ticket){
  if(!gemini)return null;
  const {data,error}=await admin.rpc('ootd_search_index_claim',{run_ticket:ticket});
  if(error)throw error;
  return data;
 },
 async store(source,text){
  const {error}=await admin.rpc('ootd_search_index_store',{
   target:source.id,revision:source.fingerprint,indexed_photo:null,
   text_vector:JSON.stringify(text),photo_vector:null,
  });
  if(error)throw error;
 },
}));
