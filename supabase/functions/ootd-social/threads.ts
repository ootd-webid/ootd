import type {SupabaseClient} from 'npm:@supabase/supabase-js@2.89.0';
import {THREADS_APP,THREADS_USER,validId,threadsText,prepareThreads,validateThreadsMetadata,threadsContainerRetryable,threadsErrorDiagnostic,type ThreadsTransport,type ThreadsVideoCheckpoint} from './threads-adapter.ts';
import {assets} from './scheduled-publisher.ts';
import {newOAuthState,hashOAuthState,threadsAuthorizeUrl,exchangeThreadsCode,verifiedSessionHash} from './threads-oauth.ts';
import {insightNames,parseThreadInsights} from './threads-insights.ts';
const root='https://graph.threads.net/';
const oauthEnabled=()=>Deno.env.get('OOTD_THREADS_OAUTH_READY')==='true';
const connectionFields='state,username,expires_at,checked_at,enabled,revision';
const queueFields='id,slot,product_name,caption,topic,content_kind,state,remote_id,error_code,style,source,provider';
const safeError=(e:unknown)=>e instanceof Error&&/^[a-z0-9_]{1,80}$/.test(e.message)?e.message:'threads_request_failed';
type Credentials={token:string;appSecret:string};
async function call(path:string,params:Record<string,string>,token='',method='GET'){
 const u=new URL(path,root);if(u.origin!==new URL(root).origin)throw Error('invalid_threads_path');
 if(method==='GET')for(const [k,v] of Object.entries(params))u.searchParams.set(k,v);
 let r:Response;try{r=await fetch(u,{method,headers:token?{Authorization:'Bearer '+token}:{},body:method==='POST'?new URLSearchParams(params):undefined,signal:AbortSignal.timeout(12000),redirect:'error'});}catch{throw Error('threads_network_error');}
 if(!r.ok){
  // Only publication failures need this diagnostic. Never log raw provider responses.
  if(method==='POST'&&/^[0-9]{1,100}\/threads_publish$/.test(path)){
   let body:unknown=null;try{body=await r.json();}catch{/* retain HTTP status for non-JSON responses */}
   console.warn(JSON.stringify({event:'threads_publish_rejected',...threadsErrorDiagnostic(r.status,body)}));
  }
  throw Error('threads_http_'+r.status);
 }
 try{return await r.json();}catch{throw Error('threads_response_invalid');}
}
async function validate(c:Credentials){
 const app=await call('oauth/access_token',{grant_type:'client_credentials',client_id:THREADS_APP,client_secret:c.appSecret});
 if(typeof app.access_token!=='string')throw Error('threads_app_token_invalid');
 const d=validateThreadsMetadata((await call('debug_token',{input_token:c.token},app.access_token)).data);
 const me=await call('me',{fields:'id,username'},c.token);
 if(!validId(me.id)||String(me.username).toLowerCase()!==THREADS_USER||d.accountId!==me.id)throw Error('threads_account_mismatch');
 return {username:THREADS_USER,account_id:me.id,expires_at:d.expiresAt};
}
async function status(db:SupabaseClient){
 const [c,q,s]=await Promise.all([db.from('ootd_threads_connection').select(connectionFields).eq('id',true).single(),db.from('ootd_threads_queue').select(queueFields).order('slot',{ascending:false}).limit(100),db.from('ootd_threads_strategy').select('enabled,times,revision').eq('id',true).single()]);
 if(c.error||q.error||s.error)throw Error('threads_status_failed');return {connection:c.data,queue:q.data,strategy:s.data,oauth_ready:oauthEnabled()&&c.data.state!=='disconnected'};
}
async function secret(db:SupabaseClient){const r=await db.rpc('ootd_threads_secret');if(r.error||!r.data?.value)throw Error('threads_not_connected');return {...r.data,credentials:JSON.parse(r.data.value) as Credentials};}
async function save(db:SupabaseClient,c:Credentials|null,metadata:unknown,revision:number){const r=await db.rpc('ootd_threads_store',{value:c?JSON.stringify(c):null,metadata,expected:revision});if(r.error||r.data!==true)throw Error('threads_connection_changed');}
// Caller is already authenticated and authorized as Owner. Never expose credentials.
export async function threadsOAuthAction(db:SupabaseClient,b:any,ownerId:string,verifiedToken:string){
 if(!oauthEnabled())throw Error('oauth_not_ready');
 const sessionHash=await verifiedSessionHash(verifiedToken,ownerId);
 if(b.action==='threads_oauth_start'){
  // This rollout reuses the existing Vault app secret; first-time manual setup remains available.
  const current=await secret(db);
  if(!/^[a-f0-9]{32}$/i.test(current.credentials.appSecret))throw Error('oauth_app_not_configured');
  const state=newOAuthState();
  const r=await db.rpc('ootd_social_oauth_start',{p_provider:'threads',p_owner:ownerId,p_session_hash:sessionHash,p_state_hash:await hashOAuthState(state)});
  if(r.error||r.data!==true)throw Error('oauth_start_rejected');
  return {authorize_url:threadsAuthorizeUrl(state)};
 }
 if(b.action!=='threads_oauth_complete'||typeof b.state!=='string'||typeof b.code!=='string')throw Error('oauth_input_invalid');
 const claimed=await db.rpc('ootd_social_oauth_consume',{p_provider:'threads',p_owner:ownerId,p_session_hash:sessionHash,p_state_hash:await hashOAuthState(b.state)});
 if(claimed.error||!Number.isSafeInteger(claimed.data))throw Error('oauth_state_expired_or_used');
 const current=await secret(db);
 if(current.revision!==claimed.data)throw Error('threads_connection_changed');
 const candidate=await exchangeThreadsCode(call,b.code,current.credentials.appSecret);
 const next={token:candidate.token,appSecret:current.credentials.appSecret};
 const metadata=await validate(next);
 if(metadata.account_id!==candidate.accountId||metadata.account_id!==current.account_id)throw Error('threads_account_mismatch');
 await save(db,next,metadata,claimed.data);
 return status(db);
}
export async function threadsAction(db:SupabaseClient,b:any){
 if(b.action==='threads_status')return status(db);
 if(b.action==='threads_insights_status'||b.action==='threads_insights_refresh'){
  if(b.action==='threads_insights_refresh'){const kick=await db.rpc('ootd_threads_insights_dispatch');if(kick.error)throw Error('threads_insights_sync_failed');}
  const report=await db.rpc('ootd_threads_insights_report');if(report.error)throw Error('threads_insights_status_failed');return report.data;
 }
 const row=await db.from('ootd_threads_connection').select('revision,state,expires_at,enabled').eq('id',true).single();if(row.error)throw Error('threads_status_failed');const c=row.data;
 if(b.action==='threads_connect'){
  if(typeof b.token!=='string'||!/^[A-Za-z0-9_|-]{20,10000}$/.test(b.token)||typeof b.appSecret!=='string'||!/^[a-f0-9]{32}$/i.test(b.appSecret))throw Error('threads_credentials_invalid');
  const next={token:b.token,appSecret:b.appSecret};await save(db,next,await validate(next),c.revision);
 }else if(b.action==='threads_disconnect'){await save(db,null,{},c.revision);}
 else if(b.action==='threads_check'){const s=await secret(db);const meta=await validate(s.credentials);await save(db,s.credentials,meta,s.revision);}
 else if(b.action==='threads_enable'){
  if(typeof b.enabled!=='boolean'||(b.enabled&&(c.state!=='valid'||Date.parse(c.expires_at)<=Date.now())))throw Error('threads_not_connected');
  const r=await db.from('ootd_threads_connection').update({enabled:b.enabled,revision:c.revision+1}).eq('id',true).eq('revision',c.revision).select('id').maybeSingle();if(r.error||!r.data)throw Error('threads_connection_changed');
 }else if(b.action==='threads_save_strategy'){
  if(typeof b.enabled!=='boolean'||!Array.isArray(b.times)||!Number.isSafeInteger(b.revision))throw Error('threads_strategy_invalid');
  const r=await db.rpc('ootd_threads_save_strategy',{active:b.enabled,slots:b.times,expected:b.revision});if(r.error||r.data!==true)throw Error('threads_strategy_invalid');
 }else if(b.action==='threads_schedule'){
  if(c.state!=='valid'||Date.parse(c.expires_at)<=Date.now())throw Error('threads_not_connected');
  if(typeof b.product!=='string'||!/^[a-f0-9-]{36}$/i.test(b.product)||typeof b.slot!=='string'||!Number.isFinite(Date.parse(b.slot))||Date.parse(b.slot)<Date.now()+60000||Date.parse(b.slot)>Date.now()+90*86400000||typeof b.caption!=='string'||typeof b.topic!=='string'||!b.topic.trim()||b.topic.length>50||/[#\r\n]/.test(b.topic)||!['text','photo','multi','reels'].includes(b.kind))throw Error('threads_schedule_invalid');
  const p=await db.from('products').select('id,name,affiliate_url,video_path,video_paths').eq('id',b.product).eq('status','active').is('deleted_at',null).single();if(p.error||!p.data)throw Error('product_changed');
  const text=threadsText(b.caption,p.data.affiliate_url);let paths:string[]=[];
  if(b.kind==='reels')paths=(p.data.video_paths?.length?p.data.video_paths:p.data.video_path?[p.data.video_path]:[]).slice(0,1);
  else if(b.kind!=='text'){
   const imgs=await db.from('product_images').select('url,alt').eq('product_id',p.data.id).order('position',{ascending:true}).limit(10);if(imgs.error)throw Error('media_lookup_failed');
   paths=(imgs.data??[]).filter(i=>!String(i.alt??'').startsWith('Visual AI:')).map(i=>i.url).slice(0,b.kind==='photo'?1:4);
   if(b.kind==='photo'){const cover=await db.rpc('ootd_cover_social_media',{target:p.data.id,kind:'photo'});if(!cover.error&&Array.isArray(cover.data)&&cover.data.length===1)paths=cover.data;}
  }
  if(b.kind==='multi'?paths.length<2:b.kind!=='text'&&paths.length!==1)throw Error('threads_media_missing');
  // Use the existing compatible rendition pipeline rather than another converter.
  await assets(db,{mode:'publish',queue_id:'',platform:'threads',product_id:p.data.id,caption:text,affiliate_url:p.data.affiliate_url,content_kind:b.kind,media_paths:paths,comment_hashtags:[]});
  const r=await db.from('ootd_threads_queue').insert({slot:new Date(b.slot).toISOString(),product_id:p.data.id,product_name:p.data.name,affiliate_url:p.data.affiliate_url,caption:text,topic:b.topic.trim(),content_kind:b.kind,media_paths:paths});
  if(r.error)throw Error(r.error.code==='23505'?'threads_slot_exists':'threads_schedule_failed');
 }else if(b.action==='threads_cancel'){
  if(typeof b.id!=='string'||!/^[a-f0-9-]{36}$/i.test(b.id))throw Error('threads_schedule_invalid');
  const r=await db.from('ootd_threads_queue').update({state:'cancelled',updated_at:new Date().toISOString()}).eq('id',b.id).in('state',['queued','generating']).select('id').maybeSingle();if(r.error||!r.data)throw Error('threads_already_processing');
 }else throw Error('threads_action_invalid');
 return status(db);
}
async function syncInsights(db:SupabaseClient,ticket:string){
 const claim=await db.rpc('ootd_threads_insights_claim',{run_ticket:ticket});if(claim.error||!claim.data)return false;
 const finish=async(outcome:string,reason:string|null)=>{const r=await db.rpc('ootd_threads_insights_finish',{run_ticket:ticket,outcome,reason});return !r.error&&r.data===true;};
 try{
  const s=await secret(db);if(s.revision!==claim.data.revision)throw Error('threads_connection_changed');
  // App-authenticated inspection; never return raw scope response or credentials.
  const app=await call('oauth/access_token',{grant_type:'client_credentials',client_id:THREADS_APP,client_secret:s.credentials.appSecret});
  if(typeof app.access_token!=='string')throw Error('threads_app_token_invalid');
  const debug=(await call('debug_token',{input_token:s.credentials.token},app.access_token)).data;
  const identity=validateThreadsMetadata(debug);if(identity.accountId!==s.account_id)throw Error('threads_account_mismatch');
  if(!debug.scopes.includes('threads_manage_insights'))return await finish('permission_missing','threads_manage_insights_missing');
  const items=Array.isArray(claim.data.items)?claim.data.items:[];let failures=0;
  await Promise.all(items.map(async(item:{queue_id:string;remote_id:string})=>{
   try{
    if(!validId(item.remote_id))throw Error('invalid_threads_id');
    const values=parseThreadInsights(await call(item.remote_id+'/insights',{metric:insightNames.join(',')},s.credentials.token));
    const r=await db.rpc('ootd_threads_insights_record',{run_ticket:ticket,target:item.queue_id,post_id:item.remote_id,metric_values:values,reason:null});
    if(r.error||r.data!==true)throw Error('threads_insights_store_failed');
   }catch(e){failures++;await db.rpc('ootd_threads_insights_record',{run_ticket:ticket,target:item.queue_id,post_id:item.remote_id,metric_values:null,reason:safeError(e)});}
  }));
  return await finish(failures?(failures===items.length?'error':'partial'):'ready',failures?'threads_insights_post_failed':null);
 }catch(e){return await finish('error',safeError(e));}
}
export async function threadsWorker(db:SupabaseClient,ticket:string,action:string){
 if(action==='insights')return syncInsights(db,ticket);
 if(action==='refresh'){
  const r=await db.from('ootd_threads_connection').update({refresh_ticket:null}).eq('id',true).eq('refresh_ticket',ticket).gt('refresh_dispatched_at',new Date(Date.now()-180000).toISOString()).select('revision').maybeSingle();
  if(r.error||!r.data)return false;
  const s=await secret(db);if(s.revision!==r.data.revision)return false;
  const renewed=await call('refresh_access_token',{grant_type:'th_refresh_token'},s.credentials.token);
  if(typeof renewed.access_token!=='string')throw Error('threads_refresh_failed');
  const next={...s.credentials,token:renewed.access_token};await save(db,next,await validate(next),s.revision);return true;
 }
 if(action!=='publish')return false;
 const claim=await db.rpc('ootd_threads_claim',{run_ticket:ticket});if(claim.error||!claim.data)return false;
 const q=claim.data;let sending=false;let savedVideoContainer:string|undefined;
 try{
  const s=await secret(db);const me=await call('me',{fields:'id,username'},s.credentials.token);if(me.id!==s.account_id||String(me.username).toLowerCase()!==THREADS_USER)throw Error('threads_account_mismatch');
  const noncommercial=q.source==='auto'&&['conversation','education','interaction'].includes(q.style)&&q.content_kind==='text'&&!q.product_id&&q.affiliate_url==='';
  const media=noncommercial?[]:await assets(db,{...q,mode:'publish',queue_id:q.id,platform:'threads',comment_hashtags:[]});
  const t:ThreadsTransport={get:(p,v)=>call(p,v,s.credentials.token),post:(p,v)=>call(p,v,s.credentials.token,'POST'),wait:ms=>new Promise(resolve=>setTimeout(resolve,ms))};
  let checkpoint:ThreadsVideoCheckpoint|undefined;
  if(q.content_kind==='reels'){
   // Bind the checkpoint to the account, caption, topic and actual rendition (not the expiring URL query).
   const payload=JSON.stringify([s.account_id,q.caption,q.topic,q.content_kind,q.media_paths,media.map(m=>new URL(m.url).pathname)]);
   const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(payload));
   const fingerprint=Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('');
   if(q.video_container_id!=null){
    if(!validId(q.video_container_id)||q.video_container_fingerprint!==fingerprint)throw Error('threads_container_payload_changed');
    savedVideoContainer=q.video_container_id;
   }
   checkpoint={container:savedVideoContainer,save:async container=>{
    const r=await db.rpc('ootd_threads_save_video_container',{run_ticket:ticket,container_id:container,fingerprint});
    if(r.error||r.data!==true)throw Error('threads_container_checkpoint_failed');
    savedVideoContainer=container;
   }};
  }
  const send=await prepareThreads(t,s.account_id,q.caption,q.topic,q.content_kind,media,checkpoint);
  const begin=await db.rpc('ootd_threads_begin',{run_ticket:ticket,expected:s.revision});if(begin.error||begin.data!==true)throw Error('threads_schedule_changed');
  sending=true;const id=await send();const r=await db.from('ootd_threads_queue').update({state:'published',remote_id:id,updated_at:new Date().toISOString()}).eq('ticket',ticket).eq('state','sending').select('id').maybeSingle();if(r.error||!r.data)throw Error('threads_receipt_missing');
 }catch(e){
  const code=safeError(e);
  if(!sending&&savedVideoContainer&&threadsContainerRetryable(code)){
   // The existing cron claims again within the original 15-minute window. No public call has begun.
   const deferred=await db.rpc('ootd_threads_defer_video_container',{run_ticket:ticket,container_id:savedVideoContainer});
   if(!deferred.error&&deferred.data===true)return true;
  }
  // Once the public send begins, even a timeout is ambiguous. Never replay it.
  await db.from('ootd_threads_queue').update({state:sending?'uncertain':'failed',error_code:code,updated_at:new Date().toISOString()}).eq('ticket',ticket).eq('state',sending?'sending':'preparing');
 }
 return true;
}
