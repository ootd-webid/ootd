import {productCopy} from './product-copy.ts';
import type {SupabaseClient} from 'npm:@supabase/supabase-js@2.89.0';
import {THREADS_APP,THREADS_USER,validId,threadsText,threadsPublicText,prepareThreads,validateThreadsMetadata,threadsContainerRetryable,threadsRetryReason,threadsErrorDiagnostic,type ThreadsTransport,type ThreadsVideoCheckpoint} from './threads-adapter.ts';
import {assets} from './scheduled-publisher.ts';
import {parseThreadsTokenResponse,threadsRequest,threadsOAuthFailure,threadsOAuthHttpCode} from './threads-oauth.ts';
import {insightNames,parseThreadInsights} from './threads-insights.ts';
const connectionFields='state,username,expires_at,checked_at,enabled,revision';
function rootCaption(text:string){
 const body=productCopy('threads',threadsPublicText(text),'').trim();
 if(!body||/https?:\/\/|www\./i.test(body))throw Error('invalid_threads_caption');
 return body;
}
const queueFields='affiliate_url,link_reply_state,id,slot,product_name,caption,topic,content_kind,state,remote_id,error_code,style,source,provider,publish_attempts,publish_retry_at,reconcile_code,reconcile_checked_at';
const safeError=(e:unknown)=>e instanceof Error&&/^[a-z0-9_]{1,80}$/.test(e.message)?e.message:'threads_request_failed';
type Credentials={token:string;appSecret:string};
export async function threadsOAuthTransport(path:string,params:Record<string,string>,token='',method='GET'){
 const req=threadsRequest(path,params,token,method);
 let r:Response;try{r=await fetch(req.url,{method,headers:req.headers as Record<string,string>,body:req.body,signal:AbortSignal.timeout(12000),redirect:'error'});}catch{throw Error(req.stage?'threads_'+req.stage+'_network_error':'threads_network_error');}
 if(!r.ok){
  // Only bounded status/code/subcode are logged; never URL, raw response, token or code.
  if(req.stage){
   let body:unknown=null;try{body=await r.json();}catch{/* non-JSON provider response */}
   console.warn(JSON.stringify(threadsOAuthFailure(req.stage,r.status,body)));
   throw Error(threadsOAuthHttpCode(req.stage,r.status));
  }
  if(method==='POST'&&/^[0-9]{1,100}\/threads_publish$/.test(path)){
   let body:unknown=null;try{body=await r.json();}catch{/* retain HTTP status for non-JSON responses */}
   console.warn(JSON.stringify({event:'threads_publish_rejected',...threadsErrorDiagnostic(r.status,body)}));
  }
  throw Error('threads_http_'+r.status);
 }
 try{return path==='oauth/access_token'&&params.grant_type==='authorization_code'?parseThreadsTokenResponse(await r.text()):await r.json();}catch(e){throw Error(e instanceof Error&&e.message==='oauth_account_invalid'?'oauth_account_invalid':'threads_response_invalid');}
}
export async function validateThreadsOAuth(c:Credentials){
 const app=await threadsOAuthTransport('oauth/access_token',{grant_type:'client_credentials',client_id:THREADS_APP,client_secret:c.appSecret});
 if(typeof app.access_token!=='string')throw Error('threads_app_token_invalid');
 const debug=(await threadsOAuthTransport('debug_token',{input_token:c.token},app.access_token)).data;
 const d=validateThreadsMetadata(debug);
 const me=await threadsOAuthTransport('me',{fields:'id,username'},c.token);
 if(!validId(me.id)||String(me.username).toLowerCase()!==THREADS_USER||d.accountId!==me.id)throw Error('threads_account_mismatch');
 return {username:THREADS_USER,account_id:me.id,expires_at:d.expiresAt,scopes:(debug.scopes as unknown[]).filter((v):v is string=>typeof v==='string')};
}
async function status(db:SupabaseClient){
 const [c,q,s]=await Promise.all([db.from('ootd_threads_connection').select(connectionFields).eq('id',true).single(),db.from('ootd_threads_queue').select(queueFields).order('slot',{ascending:false}).limit(100),db.from('ootd_threads_strategy').select('enabled,times,revision').eq('id',true).single()]);
 if(c.error||q.error||s.error)throw Error('threads_status_failed');
 const queue=q.data.map(({affiliate_url,...row})=>{
  const text=threadsPublicText(row.caption);
  const caption=row.state==='queued'&&affiliate_url?rootCaption(text):text;
  return {...row,caption};
 });
 return {connection:c.data,queue,strategy:s.data};
}
async function secret(db:SupabaseClient){const r=await db.rpc('ootd_threads_secret');if(r.error||!r.data?.value)throw Error('threads_not_connected');return {...r.data,credentials:JSON.parse(r.data.value) as Credentials};}
async function save(db:SupabaseClient,c:Credentials|null,metadata:unknown,revision:number){const r=await db.rpc('ootd_threads_store',{value:c?JSON.stringify(c):null,metadata,expected:revision});if(r.error||r.data!==true)throw Error('threads_connection_changed');}
export async function threadsAction(db:SupabaseClient,b:any){
 if(b.action==='threads_status')return status(db);
 if(b.action==='threads_insights_status'||b.action==='threads_insights_refresh'){
  if(b.action==='threads_insights_refresh'){const kick=await db.rpc('ootd_threads_insights_dispatch');if(kick.error)throw Error('threads_insights_sync_failed');}
  const report=await db.rpc('ootd_threads_insights_report');if(report.error)throw Error('threads_insights_status_failed');return report.data;
 }
 const row=await db.from('ootd_threads_connection').select('revision,state,expires_at,enabled').eq('id',true).single();if(row.error)throw Error('threads_status_failed');const c=row.data;
 if(b.action==='threads_connect'){
  if(typeof b.token!=='string'||!/^[A-Za-z0-9_|-]{20,10000}$/.test(b.token)||typeof b.appSecret!=='string'||!/^[a-f0-9]{32}$/i.test(b.appSecret))throw Error('threads_credentials_invalid');
  const next={token:b.token,appSecret:b.appSecret};await save(db,next,await validateThreadsOAuth(next),c.revision);
 }else if(b.action==='threads_disconnect'){await save(db,null,{},c.revision);}
 else if(b.action==='threads_check'){const s=await secret(db);const meta=await validateThreadsOAuth(s.credentials);await save(db,s.credentials,meta,s.revision);}
 else if(b.action==='threads_enable'){
  if(typeof b.enabled!=='boolean'||(b.enabled&&(c.state!=='valid'||Date.parse(c.expires_at)<=Date.now())))throw Error('threads_not_connected');
  const r=await db.from('ootd_threads_connection').update({enabled:b.enabled,revision:c.revision+1}).eq('id',true).eq('revision',c.revision).select('id').maybeSingle();if(r.error||!r.data)throw Error('threads_connection_changed');
 }else if(b.action==='threads_save_strategy'){
  if(typeof b.enabled!=='boolean'||!Array.isArray(b.times)||!Number.isSafeInteger(b.revision))throw Error('threads_strategy_invalid');
  const r=await db.rpc('ootd_threads_save_strategy',{active:b.enabled,slots:b.times,expected:b.revision});if(r.error||r.data!==true)throw Error('threads_strategy_invalid');
 }else if(b.action==='threads_schedule'){
  if(c.state!=='valid'||Date.parse(c.expires_at)<=Date.now())throw Error('threads_not_connected');
  if(typeof b.product!=='string'||!/^[a-f0-9-]{36}$/i.test(b.product)||typeof b.slot!=='string'||!Number.isFinite(Date.parse(b.slot))||Date.parse(b.slot)<Date.now()+60000||Date.parse(b.slot)>Date.now()+90*86400000||typeof b.caption!=='string'||typeof b.topic!=='string'||!b.topic.trim()||b.topic.length>50||/[#\r\n]/.test(b.topic)||!['text','photo','multi','reels'].includes(b.kind))throw Error('threads_schedule_invalid');
  const p=await db.from('products').select('id,name,affiliate_url').eq('id',b.product).eq('status','active').is('deleted_at',null).single();if(p.error||!p.data)throw Error('product_changed');
  if(b.kind!=='photo')throw Error('threads_lookbook_required');
  const text=threadsText(b.caption,p.data.affiliate_url);
  const cover=await db.rpc('ootd_threads_lookbook_photo',{target:p.data.id});
  if(cover.error||typeof cover.data!=='string')throw Error('threads_lookbook_required');
  const paths=[cover.data];
  // Queue the source so the existing feed rendition worker can prepare it.
  const r=await db.from('ootd_threads_queue').insert({slot:new Date(b.slot).toISOString(),product_id:p.data.id,product_name:p.data.name,affiliate_url:p.data.affiliate_url,caption:text,topic:b.topic.trim(),content_kind:'photo',media_paths:paths});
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
  const app=await threadsOAuthTransport('oauth/access_token',{grant_type:'client_credentials',client_id:THREADS_APP,client_secret:s.credentials.appSecret});
  if(typeof app.access_token!=='string')throw Error('threads_app_token_invalid');
  const debug=(await threadsOAuthTransport('debug_token',{input_token:s.credentials.token},app.access_token)).data;
  const identity=validateThreadsMetadata(debug);if(identity.accountId!==s.account_id)throw Error('threads_account_mismatch');
  if(!debug.scopes.includes('threads_manage_insights'))return await finish('permission_missing','threads_manage_insights_missing');
  const items=Array.isArray(claim.data.items)?claim.data.items:[];let failures=0;
  await Promise.all(items.map(async(item:{queue_id:string;remote_id:string})=>{
   try{
    if(!validId(item.remote_id))throw Error('invalid_threads_id');
    const values=parseThreadInsights(await threadsOAuthTransport(item.remote_id+'/insights',{metric:insightNames.join(',')},s.credentials.token));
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
  try{
   const renewed=await threadsOAuthTransport('refresh_access_token',{grant_type:'th_refresh_token'},s.credentials.token);
   if(typeof renewed.access_token!=='string'||!/^[A-Za-z0-9_|-]{20,10000}$/.test(renewed.access_token))throw Error('threads_refresh_failed');
   const next={...s.credentials,token:renewed.access_token};const verified=await validateThreadsOAuth(next);
   if(verified.account_id!==s.account_id)throw Error('threads_account_mismatch');
   await save(db,next,verified,s.revision);return true;
  }catch(e){console.warn(JSON.stringify({event:'threads_refresh_deferred',code:safeError(e)}));return false;}
 }
 if(action!=='publish')return false;
 const claim=await db.rpc('ootd_threads_claim',{run_ticket:ticket});if(claim.error||!claim.data)return false;
 const q=claim.data;const prewarm=q.prewarm===true;let sending=false;let savedVideoContainer:string|undefined;
 try{
  const s=await secret(db);const me=await threadsOAuthTransport('me',{fields:'id,username'},s.credentials.token);if(me.id!==s.account_id||String(me.username).toLowerCase()!==THREADS_USER)throw Error('threads_account_mismatch');
  const original=threadsPublicText(q.caption);
  let reply='',legacy=original;
  if(q.product_id&&q.affiliate_url){
   const product=await db.from('products').select('slug').eq('id',q.product_id).eq('status','active').is('deleted_at',null).single();
   if(!product.data?.slug)throw Error('product_changed');
   legacy=productCopy('threads',original,q.affiliate_url,product.data.slug);
   reply=productCopy('threads','',q.affiliate_url,product.data.slug).trim();
   if(!/^https:\/\/\S+$/i.test(q.affiliate_url)||!reply.includes(q.affiliate_url))throw Error('invalid_threads_caption');
   q.caption=rootCaption(original);
  }
  // Explicit missed-slot retry: read back this account's recent posts first.
  // Never create a duplicate if the exact original payload already exists.
  if(q.recovery_slot){
   const normalize=(v:unknown)=>typeof v==='string'?v.replace(/\s+/g,' ').trim():'';
   const after=Date.parse(q.slot)-60000;
   const recent=await threadsOAuthTransport(s.account_id+'/threads',{fields:'id,text,timestamp',limit:'100',since:String(Math.floor(after/1000))},s.credentials.token);
   if(!Array.isArray(recent.data)||recent.paging?.next||recent.data.some((p:any)=>!validId(p.id)||!Number.isFinite(Date.parse(p.timestamp))))throw Error('threads_recovery_readback_incomplete');
   const matches=recent.data.filter((p:any)=>Date.parse(p.timestamp)>=after&&[original,legacy,q.caption].some(v=>normalize(p.text)===normalize(v)));
   if(matches.length>0)throw Error('threads_recovery_existing_match');
  }
  if(q.affiliate_url||/https?:\/\/|www\./i.test(q.caption)){
   if(!q.affiliate_url||q.content_kind!=='photo'||!q.product_id||q.media_paths?.length!==1)throw Error('threads_lookbook_required');
   const photo=await db.from('product_images').select('id').eq('product_id',q.product_id).eq('url',q.media_paths[0]).like('alt','Visual AI: Lookbook · %').limit(1).maybeSingle();
   if(photo.error)throw Error('catalog_lookup_failed');
   if(!photo.data)throw Error('threads_lookbook_required');
  }
  const noncommercial=q.source==='auto'&&['conversation','education','interaction'].includes(q.style)&&q.content_kind==='text'&&!q.product_id&&q.affiliate_url==='';
  const media=noncommercial?[]:await assets(db,{...q,mode:'publish',queue_id:q.id,platform:'threads',comment_hashtags:[]});
  const t:ThreadsTransport={get:(p,v)=>threadsOAuthTransport(p,v,s.credentials.token),post:(p,v)=>threadsOAuthTransport(p,v,s.credentials.token,'POST'),wait:ms=>new Promise(resolve=>setTimeout(resolve,ms))};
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
  const send=await prepareThreads(t,s.account_id,q.caption,q.product_id?'':q.topic,q.content_kind,media,checkpoint);
  if(prewarm){
   const finished=await db.rpc('ootd_threads_finish_prewarm',{run_ticket:ticket,ready:true,reason:null});
   if(finished.error||finished.data!==true)throw Error('threads_prewarm_receipt_failed');
   return true;
  }
  const begin=await db.rpc('ootd_threads_begin',{run_ticket:ticket,expected:s.revision});if(begin.error||begin.data!==true)throw Error('threads_schedule_changed');
  sending=true;const id=await send();const r=await db.from('ootd_threads_queue').update({state:'published',remote_id:id,link_reply_state:reply?'preparing':null,error_code:null,publish_retry_at:null,updated_at:new Date().toISOString()}).eq('ticket',ticket).eq('state','sending').select('id').maybeSingle();if(r.error||!r.data)throw Error('threads_receipt_missing');
  if(reply){
   const queueId=r.data.id;
   // The root receipt is permanent. Never replay the root or an ambiguous reply.
   const record=async(state:string,remote:string|null=null)=>{
    const saved=await db.from('ootd_threads_queue').update({link_reply_state:state,link_reply_id:remote})
     .eq('id',queueId).eq('remote_id',id).eq('state','published').eq('link_reply_state','preparing').select('id').maybeSingle();
    if(saved.error||!saved.data)throw Error('reply_receipt_missing');
   };
   let attempted=false;
   try{
    const publishReply=await prepareThreads(t,s.account_id,reply,'','text',[],undefined,id);
    attempted=true;
    await record('published',await publishReply());
   }catch{
    await record(attempted?'uncertain':'failed').catch(()=>console.warn('Threads reply receipt unavailable'));
   }
  }
 }catch(e){
  const code=safeError(e);
  if(prewarm&&!sending){
   // No public side effect is possible during prewarm. Leave the original slot intact.
   const deferred=await db.rpc('ootd_threads_finish_prewarm',{run_ticket:ticket,ready:false,reason:code});
   if(deferred.error||deferred.data!==true)console.warn('Threads prewarm receipt unavailable:',code);
   return true;
  }
  if(!sending&&threadsContainerRetryable(code)){
   // Bounded pre-send retry only. The same video checkpoint is preserved when present.
   const reason=threadsRetryReason(code);if(reason!==code)console.warn('Threads media preparation deferred:',code);
   const deferred=await db.rpc('ootd_threads_retry_pre_send',{run_ticket:ticket,reason});
   if(!deferred.error&&deferred.data===true)return true;
  }
  // Once the public send begins, even a timeout is ambiguous. Never replay it.
  await db.from('ootd_threads_queue').update({state:sending?'uncertain':'failed',error_code:code,updated_at:new Date().toISOString()}).eq('ticket',ticket).eq('state',sending?'sending':'preparing');
 }
 return true;
}

export async function prepareJournalThread(db:SupabaseClient,text:string){
 const s=await secret(db);
 const me=await threadsOAuthTransport('me',{fields:'id,username'},s.credentials.token);
 if(me.id!==s.account_id||String(me.username).toLowerCase()!==THREADS_USER)throw Error('threads_account_mismatch');
 const api:ThreadsTransport={
  get:(p,v)=>threadsOAuthTransport(p,v,s.credentials.token),
  post:(p,v)=>threadsOAuthTransport(p,v,s.credentials.token,'POST'),
  wait:ms=>new Promise(resolve=>setTimeout(resolve,ms))
 };
 return prepareThreads(api,s.account_id,text,'Fashion','text',[]);
}
