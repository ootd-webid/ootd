import {linkedSlug} from './product-copy.ts';
import {storyImage} from './journal-story-image.ts';
import {prepareInstagramStory} from './story-adapter.ts';
import {journalCaption} from './journal-caption.ts';
import {createClient} from 'npm:@supabase/supabase-js@2.89.0';
import {calendarError,legacyCalendar,isoDate,datePlus} from './calendar.ts';
import {prepareJournalThread,threadsAction,threadsWorker,validateThreadsOAuth,threadsOAuthTransport} from './threads.ts';
import {socialOAuthAction,oauthPublicConfig} from './social-oauth.ts';
import {META_APP,META_GRAPH} from './meta-oauth.ts';
import {readEngagement} from './meta-engagement.ts';
import {probeMetaCapabilities,probeStoryCapabilities,probeInstagramProductTags} from './meta-capabilities.ts';
import {scheduledPublication,transport,verifyInstagramHashtagComment} from './scheduled-publisher.ts';
import {storyWorker} from './story-publisher.ts';
import {facebookStoryReceiptMatches} from './story-adapter.ts';
import {interpretRecovery} from './publication-recovery.ts';
import {commentWorker,commentStatus} from './comment-worker.ts';
import {messageWebhook,messageSetup} from './message-webhook.ts';
import {messageWorker,messageStatus,messageScopes} from './message-worker.ts';
const env=(n:string)=>Deno.env.get(n)||'';
const named=(n:string)=>{try{return JSON.parse(env(n)).default||'';}catch{return '';}};
const url=env('SUPABASE_URL'),key=named('SUPABASE_PUBLISHABLE_KEYS')||env('SUPABASE_PUBLISHABLE_KEY')||env('SUPABASE_ANON_KEY'),secret=named('SUPABASE_SECRET_KEYS')||env('SUPABASE_SECRET_KEY')||env('SUPABASE_SERVICE_ROLE_KEY');
const opts={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const db=createClient(url,secret,opts);
const APP=META_APP,PAGE='1468378443028346',IG='17841453819874948',GRAPH=META_GRAPH;
const origins=new Set(['https://studio.ootd.web.id','http://127.0.0.1:4173']);
const platforms=['facebook_feed','facebook_reels','instagram_feed','instagram_reels'];
const publicConnection='state,page_name,instagram_username,expires_at,data_expires_at,checked_at';
type Credentials={token:string;appSecret:string};
type Connection={state:string;page_name:string|null;instagram_username:string|null;expires_at:string|null;data_expires_at:string|null;checked_at:string};
class InvalidToken extends Error{constructor(message:string,readonly definitive=false){super(message);}}
async function graph(path:string,token:string,params:Record<string,string>){
 const u=new URL(path,GRAPH);for(const [k,v] of Object.entries(params))u.searchParams.set(k,v);
 const r=await fetch(u,{headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(12000),redirect:'error'});
 if(!r.ok){if(r.status===400||r.status===401||r.status===403){const reason=path==='debug_token'?'Periksa App Secret, aplikasi OOTD Studio dan masa berlaku token.':path==='me/accounts'?'Periksa izin pages_show_list dan akses halaman OOTD.':'Periksa izin Facebook Page dan akun Instagram yang terhubung.';throw new InvalidToken(reason);}throw Error('Meta sementara tidak tersedia.');}
 return await r.json();
}
const uuid=(v:string)=>/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v);
const date=(n:unknown)=>typeof n==='number'&&n>0&&Number.isFinite(n)?new Date(n*1000).toISOString():null;
async function validate(c:Credentials):Promise<{verified:Connection;credentials:Credentials;scopes:string[]}>{
 const inspect=async(token:string)=>(await graph('debug_token',APP+'|'+c.appSecret,{input_token:token})).data;
 let d=await inspect(c.token),token=c.token;
 if(!d?.is_valid||String(d.app_id)!==APP)throw new InvalidToken('Token tidak valid atau bukan milik aplikasi OOTD Studio.',d?.is_valid===false||(d?.is_valid===true&&String(d.app_id)!==APP));
 if(d.type==='USER'){
  let after:string|undefined;let page:any;
  for(let i=0;i<5;i++){
   const accounts=await graph('me/accounts',token,{fields:'id,access_token,instagram_business_account{id}',limit:'100',...(after?{after}:{})});
   page=accounts.data?.find((p:any)=>p.id===PAGE);
   if(page||!accounts.paging?.next||!accounts.paging?.cursors?.after)break;
   after=String(accounts.paging.cursors.after);
  }
  if(!page?.access_token||page.instagram_business_account?.id!==IG)throw new InvalidToken('Facebook Page atau Instagram OOTD tidak ditemukan pada akses token pengguna.');
  token=String(page.access_token);d=await inspect(token);
 }
 if(!d?.is_valid||String(d.app_id)!==APP||d.type!=='PAGE'||(d.profile_id&&String(d.profile_id)!==PAGE))throw new InvalidToken('Gunakan token Facebook Page OOTD yang valid.');
 const missing=['pages_manage_posts','pages_read_engagement','instagram_basic','instagram_content_publish'].filter(s=>!Array.isArray(d.scopes)||!d.scopes.includes(s));
 if(missing.length)throw new InvalidToken('Izin belum lengkap: '+missing.join(', ')+'.',Array.isArray(d.scopes));
 const [p,ig]=await Promise.all([graph('me',token,{fields:'id,name'}),graph(IG,token,{fields:'id,username'})]);
 if(String(p.id)!==PAGE||String(ig.id)!==IG)throw new InvalidToken('Token tidak sesuai dengan Facebook dan Instagram OOTD.',typeof p.id==='string'&&typeof ig.id==='string');
 return {credentials:{token,appSecret:c.appSecret},scopes:(d.scopes as unknown[]).filter((v):v is string=>typeof v==='string'),verified:{state:'valid',page_name:String(p.name||'OOTD').slice(0,100),instagram_username:String(ig.username||'ootd.web.id').slice(0,100),expires_at:date(d.expires_at),data_expires_at:date(d.data_access_expires_at),checked_at:new Date().toISOString()}};
}
async function event(name:string){const r=await db.from('ootd_social_events').insert({event:name});if(r.error)throw Error('Riwayat tidak dapat disimpan.');}
const queueFields='products(slug),id,platform,slot,product_id,product_name,caption,affiliate_url,state,content_kind,media_paths,revision,edited_at,comment_hashtags,archived_at';
async function attachReceipts(queue:any[]){
 const ids=queue.map(row=>row.id);
 const r=ids.length?await db.from('ootd_social_publications').select('queue_id,state,attempts,remote_id,published_at,error_code,comment_state,reconcile_code,reconcile_checked_at').in('queue_id',ids):{data:[],error:null};
 if(r.error)throw Error('Status publikasi gagal dimuat.');
 const receipts=new Map((r.data??[]).map(row=>[row.queue_id,row]));
 // Supplement existing receipts without making Studio depend on migration timing.
 const [checks,stories]=ids.length?await Promise.all([
  db.from('ootd_social_publications').select('queue_id,comment_verification_code,comment_verified_at').in('queue_id',ids),
  db.from('ootd_story_jobs').select('queue_id,state,error_code,remote_id,published_at').in('queue_id',ids)
 ]):[{data:[],error:null},{data:[],error:null}];
 const checked=new Map((checks.error?[]:checks.data??[]).map(row=>[row.queue_id,row]));
 const storyJobs=new Map((stories.error?[]:stories.data??[]).map(row=>[row.queue_id,row]));
 return queue.map(({products,...row})=>({...row,product_slug:row.state==='draft'&&!receipts.has(row.id)?linkedSlug(products):null,publication:receipts.has(row.id)?{...receipts.get(row.id),...checked.get(row.id)}:null,story:storyJobs.get(row.id)??null}));
}
async function queueForDate(date:string){
 const r=await db.from('ootd_social_queue').select(queueFields).eq('editorial',false).gte('slot',date+'T00:00:00+07:00').lt('slot',datePlus(date,1)+'T00:00:00+07:00').order('slot',{ascending:true}).order('platform',{ascending:true});
 if(r.error)throw Error('Antrean tanggal gagal dimuat.');
 return attachReceipts(r.data??[]);
}
async function snapshot(){
 const now=new Date().toISOString();
 const [c,s,q,h,e,p]=await Promise.all([db.from('ootd_social_connection').select(publicConnection).eq('id',true).single(),db.from('ootd_social_settings').select('enabled,platforms,days,times,caption_mode,calendar,updated_at').eq('id',true).single(),db.from('ootd_social_queue').select(queueFields).eq('editorial',false).gte('slot',now).order('slot',{ascending:true}).limit(80),db.from('ootd_social_queue').select(queueFields).eq('editorial',false).lt('slot',now).order('slot',{ascending:false}).limit(80),db.from('ootd_social_events').select('id,event,created_at').order('created_at',{ascending:false}).limit(20),db.from('products').select('id,name').eq('status','active').is('deleted_at',null).order('created_at',{ascending:false}).limit(200)]);
 if([c,s,q,h,e,p].some(x=>x.error)||!s.data||!c.data)throw Error('Data automasi gagal dimuat.');
 const market=await db.rpc('ootd_market_status');if(market.error)throw Error('Sinkronisasi produk gagal dimuat.');
 const queue=[...q.data!,...h.data!];
 const [control,withReceipts]=await Promise.all([db.from('ootd_social_publish_control').select('enabled_since').eq('id',true).single(),attachReceipts(queue)]);
 if(control.error)throw Error('Status publikasi gagal dimuat.');
 return {market:market.data,connection:c.data,settings:{...s.data,calendar:s.data.calendar??legacyCalendar(s.data)},queue:withReceipts,publish_enabled_since:control.data.enabled_since,events:e.data,products:p.data};
}
type HealthProvider='meta'|'threads';
async function healthStatus(p:HealthProvider){const r=await db.rpc('ootd_social_health_status',{p_provider:p});return r.error?null:r.data;}
async function authorizeComments(provider:string,revision:number){
 if(provider==='threads'){
  const saved=await db.rpc('ootd_threads_secret');if(saved.error||!saved.data?.value||saved.data.revision!==revision)throw Error('connection_changed');
  const credentials=JSON.parse(saved.data.value);const verified=await validateThreadsOAuth(credentials);
  if(verified.account_id!==saved.data.account_id)throw Error('account_changed');
  return {scopes:verified.scopes,ownId:verified.account_id,ownUsername:verified.username,call:(path:string,params:Record<string,string>,method:'GET'|'POST'='GET')=>threadsOAuthTransport(path,params,credentials.token,method)};
 }
 if(provider!=='facebook'&&provider!=='instagram')throw Error('provider_invalid');
 const current=await db.from('ootd_social_connection').select('revision').eq('id',true).single();
 const saved=await db.rpc('ootd_social_read_secret');if(current.error||current.data.revision!==revision||saved.error||!saved.data?.value)throw Error('connection_changed');
 const verified=await validate(JSON.parse(saved.data.value));
 return {scopes:verified.scopes,ownId:provider==='facebook'?PAGE:IG,ownUsername:verified.verified.instagram_username??'',call:async(path:string,params:Record<string,string>,method:'GET'|'POST'='GET')=>{
  if(!/^[0-9_]{1,100}[/](comments|replies)$/.test(path))throw Error('comment_path_invalid');
  if(method==='GET')return graph(path,verified.credentials.token,params);
  const u=new URL(path,GRAPH);
  const r=await fetch(u,{method:'POST',headers:{Authorization:'Bearer '+verified.credentials.token},body:new URLSearchParams(params),signal:AbortSignal.timeout(12000),redirect:'error'});
  if(!r.ok)throw Error('comment_provider_rejected');
  return await r.json();
 }};
}
async function publicationRecovery(ticket:string){
 const claim=await db.rpc('ootd_publication_recovery_claim',{p_ticket:ticket});
 if(claim.error||!claim.data||!Number.isSafeInteger(claim.data.revision))return false;
 const job=claim.data,rev=job.revision;
 let result:{code:string;remote:string|null}={code:'provider_unavailable',remote:null};
 try{
  if(typeof job.checkpoint!=='string'||!/^[0-9]{1,100}$/.test(job.checkpoint))result={code:'manual_review',remote:null};
  else if(job.provider==='threads'&&job.platform==='threads'){
   const saved=await db.rpc('ootd_threads_secret');if(saved.error||!saved.data?.value||saved.data.revision!==rev)throw Error('connection_changed');
   const c=JSON.parse(saved.data.value);const account=await validateThreadsOAuth(c);
   if(account.account_id!==saved.data.account_id)throw Error('account_changed');
   result=interpretRecovery('threads',job.checkpoint,await threadsOAuthTransport(job.checkpoint,{fields:'id,status'},c.token));
  }else if(job.provider==='meta'&&['facebook_reels','instagram_feed','instagram_reels'].includes(job.platform)){
   const saved=await db.rpc('ootd_social_read_secret');if(saved.error||!saved.data?.value)throw Error('connection_changed');
   const c=await validate(JSON.parse(saved.data.value));
   result=interpretRecovery(job.platform,job.checkpoint,await graph(job.checkpoint,c.credentials.token,{fields:job.platform==='facebook_reels'?'id,status':'id,status_code'}));
  }
 }catch{/* Safe code only; no raw response or credentials. */}
 const done=await db.rpc('ootd_publication_recovery_finish',{p_ticket:ticket,p_expected:rev,p_code:result.code,p_remote:result.remote});
 return !done.error&&done.data===true;
}
async function healthCheck(ticket:string){
 const claim=await db.rpc('ootd_social_health_claim',{p_ticket:ticket});
 if(claim.error||!claim.data||!Number.isSafeInteger(claim.data.revision))return false;
 const p=claim.data.provider as HealthProvider,rev=claim.data.revision;
 if(p!=='meta'&&p!=='threads')return false;
 let state='attention',code:string|null='provider_unavailable',metadata:unknown=null;
 try{
  const row=await db.from(p==='meta'?'ootd_social_connection':'ootd_threads_connection').select('revision,secret_id,expires_at'+(p==='meta'?',data_expires_at':',account_id')).eq('id',true).single();
  if(row.error||!row.data)throw Error('health_revision_changed');
  const current=row.data as unknown as {revision:number;secret_id:string|null;expires_at:string|null;data_expires_at?:string|null;account_id?:string|null};
  if(current.revision!==rev)throw Error('health_revision_changed');
  if(!current.secret_id){state='disconnected';code=null;}
  else if([current.expires_at,current.data_expires_at].some(v=>v&&Date.parse(v)<=Date.now())){state='invalid';code='token_expired';}
  else{
   const saved=await db.rpc(p==='meta'?'ootd_social_read_secret':'ootd_threads_secret');
   if(saved.error||!saved.data?.value||saved.data.revision!==rev)throw Error('health_revision_changed');
   const credentials=JSON.parse(saved.data.value) as Credentials;
   if(p==='meta'){
    const v=await validate(credentials);metadata=v.verified;
    if(v.credentials.token!==credentials.token)throw Error('health_token_changed');
    // The existing one-use health ticket authorizes fixed GET-only observations.
    // Probe failures must not invalidate the otherwise healthy primary connection.
    try{
     const report=await probeStoryCapabilities(v.scopes,PAGE,IG,async(path,params)=>{
      const u=new URL(path,GRAPH);for(const [k,value] of Object.entries(params))u.searchParams.set(k,value);
      const res=await fetch(u,{method:'GET',headers:{Authorization:'Bearer '+v.credentials.token},signal:AbortSignal.timeout(8000),redirect:'error'});
      return {status:res.status,payload:await res.json().catch(()=>null)};
     });
     const latest=await db.from('ootd_social_connection').select('revision').eq('id',true).single();
     if(!latest.error&&latest.data?.revision===rev){
      await db.from('ootd_social_health').update({story_capability:report,story_capability_revision:rev,story_capability_checked_at:new Date().toISOString()})
       .eq('provider','meta').eq('ticket',ticket).not('claimed_at','is',null);
     }
    }catch{/* A capability observation is optional and never initiates a public send. */}
    // Confirm only already acknowledged Facebook Story sends. The provider ID is recorded
     // exclusively by the Facebook send path. Include crash/timeout outcomes with a saved
     // receipt, not only story_receipt_pending. Never issue a public POST.
    try{
     if(v.scopes.includes('pages_read_engagement')){
      const pending=await db.from('ootd_story_jobs').select('queue_id,draft_revision,provider_post_id,updated_at')
       .eq('state','uncertain').is('remote_id',null).not('provider_post_id','is',null)
       .gte('slot',new Date(Date.now()-24*3600000).toISOString()).order('slot').limit(12);
      if(!pending.error&&pending.data?.length){
       const result=await transport(GRAPH,v.credentials.token).get(PAGE+'/stories',{fields:'post_id,status',limit:'100'});
       for(const story of pending.data){
        if(!facebookStoryReceiptMatches(result,story.provider_post_id))continue;
        const latest=await db.from('ootd_social_connection').select('revision').eq('id',true).single();
        if(latest.error||latest.data?.revision!==rev)break;
        // Exact same queue/revision/receipt and snapshot; concurrent changes win.
        await db.from('ootd_story_jobs').update({state:'published',remote_id:story.provider_post_id,published_at:story.updated_at,error_code:null,updated_at:new Date().toISOString()})
         .eq('queue_id',story.queue_id).eq('draft_revision',story.draft_revision).eq('provider_post_id',story.provider_post_id).eq('state','uncertain').eq('updated_at',story.updated_at).is('remote_id',null);
       }
      }
     }
    }catch{/* Lack of a matching receipt remains uncertain. */}
    // Bounded backlog read-back using recorded comment IDs only; never create a second comment.
    // Prioritize unverified receipts over recent successful reads, and keep failures isolated.
    try{
     if(v.scopes.includes('instagram_manage_comments')){
      const recent=await db.from('ootd_social_publications').select('queue_id,comment_id,comment_verified_at').in('platform',['instagram_feed','instagram_reels'])
       .eq('state','published').eq('comment_state','published').not('comment_id','is',null).gte('published_at',new Date(Date.now()-30*86400000).toISOString())
       .or('comment_verified_at.is.null,comment_verified_at.lt.'+new Date(Date.now()-86400000).toISOString())
       .order('comment_verified_at',{ascending:true,nullsFirst:true}).limit(16);
      if(!recent.error){
       const rows=recent.data??[],t=transport(GRAPH,v.credentials.token);
       for(let i=0;i<rows.length;i+=4){
        const latest=await db.from('ootd_social_connection').select('revision').eq('id',true).single();
        if(latest.error||latest.data.revision!==rev)break;
        await Promise.all(rows.slice(i,i+4).map(row=>verifyInstagramHashtagComment(db,t,row.queue_id,row.comment_id)));
       }
      }
     }
    }catch{/* The connection health check remains independent of comment read-back. */}

   }else{
    const v=await validateThreadsOAuth(credentials);
    if(v.account_id!==current.account_id){state='invalid';code='threads_account_mismatch';}
    else metadata=v;
   }
   if(state!=='invalid'){state='healthy';code=null;}
  }
 }catch(e){
  // Generic HTTP rejection, network failure or malformed response is not proof of revocation.
  if(p==='meta'&&e instanceof InvalidToken&&e.definitive){state='invalid';code='meta_token_or_permission_invalid';}
  else if(p==='threads'&&e instanceof Error&&['threads_app_mismatch','threads_basic_missing','threads_publish_scope_missing','threads_account_mismatch'].includes(e.message)){state='invalid';code=e.message;}
  else{state='attention';code=e instanceof Error&&/^(?:health|threads)_[a-z0-9_]{1,70}$/.test(e.message)?e.message:'provider_unavailable';}
 }
 const finished=await db.rpc('ootd_social_health_finish',{p_ticket:ticket,p_expected:rev,p_state:state,p_code:code,p_metadata:metadata});
 return !finished.error&&finished.data===true;
}
async function authorizeMessages(revision:number,provider:string){
 const current=await db.from('ootd_social_connection').select('revision').eq('id',true).single();
 const saved=await db.rpc('ootd_social_read_secret');if(current.error||current.data.revision!==revision||saved.error||!saved.data?.value)throw Error('connection_changed');
 const verified=await validate(JSON.parse(saved.data.value));
 return {token:verified.credentials.token,account:provider==='facebook'?PAGE:IG,graph:GRAPH,scopes:verified.scopes};
}
const messageCallback='https://iwpnvfoyjxhgaiegnaza.supabase.co/functions/v1/ootd-social/webhook';
async function publishPinterest(ticket:string){
 if(!uuid(ticket)||env('OOTD_PINTEREST_STANDARD_ACCESS')!=='true')return false;
 const claim=await db.from('ootd_pinterest_jobs').update({state:'sending'}).eq('ticket',ticket).eq('state','queued')
  .gte('created_at',new Date(Date.now()-15*60_000).toISOString()).select('*').maybeSingle();
 if(claim.error||!claim.data)return false;
 const job=claim.data;
 let sending=false;
 try{
  const [session,connection,product,photo]=await Promise.all([
   db.rpc('ootd_pinterest_board_session'),
   db.from('ootd_pinterest_connection').select('board_id,affiliate_board_id,publishing_enabled').eq('id',true).single(),
   db.from('products').select('status,deleted_at,affiliate_url').eq('id',job.product_id).single(),
   db.from('product_images').select('id').eq('product_id',job.product_id).eq('url',job.image_path).like('alt','Visual AI:%').limit(1).maybeSingle(),
  ]);
  if(session.error||!session.data?.token||session.data.revision!==job.connection_revision||
    !connection.data?.publishing_enabled||(job.stage==='BOFU'?connection.data.affiliate_board_id:connection.data.board_id)!==job.board_id)throw Error('connection_changed');
  if(product.error||product.data?.status!=='active'||product.data.deleted_at||!photo.data||
    (job.stage==='BOFU'&&product.data.affiliate_url!==job.destination))throw Error('product_changed');
  const signed=await db.storage.from('fashion-images').createSignedUrl(job.image_path,1800);
  if(signed.error||!signed.data?.signedUrl)throw Error('photo_unavailable');
  const copy:Record<string,[string,string]>={
   inspiration:['Inspirasi outfit modest','Simpan ide outfit ini untuk referensi gaya modest.'],
   styling:['Ide padu padan outfit','Padukan dengan aksesori sederhana agar detail pada foto tetap jadi fokus.'],
   color:['Inspirasi warna outfit','Gunakan warna pada foto sebagai titik awal untuk memilih aksesori bernuansa netral.'],
   product_shop:['Ide belanja outfit modest','Buka halaman produk untuk melihat pilihan warna dan ukuran. Tautan afiliasi.'],
   product_details:['Detail pilihan outfit modest','Lihat detail, pilihan warna, dan ukuran yang tersedia di toko. Tautan afiliasi.'],
   product_pick:['Rekomendasi outfit modest','Cek produk ini di toko untuk mengetahui harga dan stok terbaru. Tautan afiliasi.'],
  };
  const fallback=job.stage==='BOFU'?'product_pick':job.stage==='MOFU'?'styling':'inspiration';
  const [title,description]=copy[job.style]??copy[fallback];
  sending=true;
  const response=await fetch('https://api.pinterest.com/v5/pins',{
   method:'POST',redirect:'error',signal:AbortSignal.timeout(18000),
   headers:{Authorization:'Bearer '+session.data.token,'Content-Type':'application/json'},
   body:JSON.stringify({board_id:job.board_id,title:(title+': '+job.product_name).slice(0,100),
    description:(job.product_name+'. '+description).slice(0,500),alt_text:('Foto editorial '+job.product_name).slice(0,500),
    link:job.destination,media_source:{source_type:'image_url',url:signed.data.signedUrl}})
  });
  if(!response.ok){
   if(response.status<500) sending=false;
   throw Error('pinterest_http_'+response.status);
  }
  const pin=await response.json();
  if(typeof pin.id!=='string'||!/^[0-9]{1,32}$/.test(pin.id))throw Error('confirmation_missing');
  await db.from('ootd_pinterest_jobs').update({state:'published',remote_id:pin.id}).eq('slot',job.slot).eq('state','sending');
 }catch(e){
  const code=e instanceof Error&&/^(connection_changed|product_changed|photo_unavailable|confirmation_missing|pinterest_http_[0-9]{3})$/.test(e.message)?e.message:'worker_error';
  await db.from('ootd_pinterest_jobs').update({state:sending?'unknown':'failed',error_code:code}).eq('slot',job.slot).eq('state','sending');
 }
 return true;
}

Deno.serve(async req=>{
 if(new URL(req.url).pathname.endsWith('/ootd-social/webhook'))return messageWebhook(db,req,PAGE,IG);
 const origin=req.headers.get('origin')||'',headers:Record<string,string>={'Content-Type':'application/json','Cache-Control':'no-store','Vary':'Origin'};
 if(origins.has(origin)){headers['Access-Control-Allow-Origin']=origin;headers['Access-Control-Allow-Methods']='POST, OPTIONS';headers['Access-Control-Allow-Headers']='authorization, apikey, content-type, x-client-info';}
 const respond=(status:number,data:unknown)=>new Response(JSON.stringify(data),{status,headers});
 if(origin&&!origins.has(origin))return respond(403,{error:'Origin tidak diizinkan.'});
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
 if(req.method!=='POST')return respond(405,{error:'Metode tidak diizinkan.'});
 try{
  const insightTicket=req.headers.get('x-ootd-meta-insights-ticket');
  if(insightTicket!==null){
   if(origin||!uuid(insightTicket))return respond(403,{error:'Tiket tidak valid.'});
   const claim=await db.rpc('ootd_meta_engagement_claim',{run_ticket:insightTicket});if(claim.error||!claim.data)return respond(403,{accepted:false});
   const finish=async(outcome:string)=>{const r=await db.rpc('ootd_meta_engagement_finish',{run_ticket:insightTicket,outcome});return !r.error&&r.data===true;};
   let outcome='unavailable';
   try{
    const {revision,items}=claim.data;
    if(!Number.isSafeInteger(revision)||!Array.isArray(items)||items.length>4)throw Error('invalid_claim');
    const current=await db.from('ootd_social_connection').select('revision').eq('id',true).single();
    const saved=await db.rpc('ootd_social_read_secret');if(current.error||current.data.revision!==revision||saved.error||!saved.data?.value)throw Error('connection_changed');
    const v=await validate(JSON.parse(saved.data.value));
    const results=await Promise.all(items.map(async row=>{
     const r=await readEngagement(row,v.scopes,(path,params)=>graph(path,v.credentials.token,params));
     const stored=await db.rpc('ootd_meta_engagement_record',{run_ticket:insightTicket,target:row.queue_id,post_id:row.remote_id,p_reactions:r.reactions,p_comments:r.comments,p_state:r.state});
     // Recheck existing Instagram comment receipts via the same authenticated read-only job.
     // Missing/deleted/hidden comments are observations, not a reason to create duplicates.
     if(row.platform.startsWith('instagram_')&&v.scopes.includes('instagram_manage_comments')){
      const comment=await db.from('ootd_social_publications').select('comment_id,comment_verified_at').eq('queue_id',row.queue_id).eq('remote_id',row.remote_id).eq('state','published').eq('comment_state','published').maybeSingle();
      if(!comment.error&&comment.data?.comment_id&&(!comment.data.comment_verified_at||Date.parse(comment.data.comment_verified_at)<Date.now()-86400000))
       await verifyInstagramHashtagComment(db,transport(GRAPH,v.credentials.token),row.queue_id,comment.data.comment_id);
     }
     return !stored.error&&stored.data===true?r.state:'unavailable';
    }));
    outcome=results.every(s=>s==='measured')?'ready':results.some(s=>s==='measured'||s==='partial')?'partial':'unavailable';
   }catch{/* Bounded diagnostics only. No provider credentials or payloads in logs. */}
   const accepted=await finish(outcome);return respond(accepted?200:409,{accepted});
  }
  const storyTicket=req.headers.get('x-ootd-story-ticket');
  if(storyTicket!==null){
   if(origin||!uuid(storyTicket)||env('OOTD_SOCIAL_PUBLISH_READY')!=='true')return respond(403,{error:'Tiket tidak valid.'});
   const raw=await req.text();if(raw.length>200)return respond(400,{error:'Permintaan tidak valid.'});let body;try{body=JSON.parse(raw);}catch{return respond(400,{error:'Permintaan tidak valid.'});}
   if(body?.action!=='publish_story')return respond(400,{error:'Permintaan tidak valid.'});
   const accepted=await storyWorker(db,storyTicket,IG,GRAPH,async c=>{const v=await validate(c);return {...v.credentials,scopes:v.scopes};},PAGE);
   return respond(accepted?200:403,{accepted});
  }
  const messageTicket=req.headers.get('x-ootd-message-ticket');
  if(messageTicket!==null){if(origin||!uuid(messageTicket))return respond(403,{error:'Tiket tidak valid.'});const accepted=await messageWorker(db,messageTicket,authorizeMessages);return respond(accepted?200:403,{accepted});}
  const commentTicket=req.headers.get('x-ootd-comment-ticket');
  if(commentTicket!==null){
   if(origin||!uuid(commentTicket))return respond(403,{error:'Tiket tidak valid.'});
   const accepted=await commentWorker(db,commentTicket,authorizeComments);return respond(accepted?200:403,{accepted});
  }
  const recoveryTicket=req.headers.get('x-ootd-recovery-ticket');
  if(recoveryTicket!==null){
   if(origin||!uuid(recoveryTicket))return respond(403,{error:'Tiket tidak valid.'});
   const accepted=await publicationRecovery(recoveryTicket);return respond(accepted?200:403,{accepted});
  }
  const healthTicket=req.headers.get('x-ootd-health-ticket');
  if(healthTicket!==null){
   if(origin||!uuid(healthTicket))return respond(403,{error:'Tiket tidak valid.'});
   const accepted=await healthCheck(healthTicket);return respond(accepted?200:403,{accepted});
  }
  const journalTicket=req.headers.get('x-ootd-journal-social');
  if(journalTicket!==null){
   if(origin||!uuid(journalTicket)||env('OOTD_SOCIAL_PUBLISH_READY')!=='true')return respond(403,{accepted:false});
   return respond(await publishJournal(journalTicket)?200:403,{received:true});
  }
  const threadTicket=req.headers.get('x-ootd-threads-ticket');
  if(threadTicket!==null){if(origin||!uuid(threadTicket))return respond(403,{error:'Tiket tidak valid.'});const raw=await req.text();if(raw.length>200)return respond(400,{error:'Permintaan tidak valid.'});let payload;try{payload=JSON.parse(raw);}catch{return respond(400,{error:'Permintaan tidak valid.'});}try{const accepted=await threadsWorker(db,threadTicket,payload?.action);return respond(accepted?200:403,{accepted});}catch{return respond(503,{error:'Threads tidak tersedia.'});}}
  const ticket=req.headers.get('x-ootd-publish-ticket');
  if(ticket!==null){
   if(env('OOTD_SOCIAL_PUBLISH_READY')!=='true')return respond(503,{error:'Publisher belum aktif.'});
   if(origin||!uuid(ticket))return respond(403,{error:'Tiket tidak valid.'});
   const raw=await req.text();if(raw.length>200)return respond(400,{error:'Permintaan tidak valid.'});
   let payload;try{payload=JSON.parse(raw);}catch{return respond(400,{error:'Permintaan tidak valid.'});}
   if(payload?.action!=='publish_scheduled')return respond(400,{error:'Permintaan tidak valid.'});
   const result=await scheduledPublication(db,ticket,PAGE,IG,GRAPH,async c=>{const v=await validate(c);return {...v.credentials,scopes:v.scopes};});
   // Do not reveal work IDs, credentials, signed URLs, or the ticket itself.
   return respond(result.processed?200:403,{accepted:result.processed});
  }
  const pinterestTicket=req.headers.get('x-ootd-pinterest-ticket');
  if(pinterestTicket){const accepted=await publishPinterest(pinterestTicket);return respond(accepted?200:403,{accepted});}
  const token=req.headers.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1];if(!token)return respond(401,{error:'Sesi tidak sah.'});
  const client=createClient(url,key,{...opts,global:{headers:{Authorization:'Bearer '+token}}});
  const user=await client.auth.getUser(token);if(user.error||!user.data.user)return respond(401,{error:'Sesi tidak sah.'});
  const owner=await client.rpc('ootd_team_owner');if(owner.error)return respond(503,{error:'Hak akses Owner belum dapat diperiksa.'});if(owner.data!==true)return respond(403,{error:'Akses Owner atau sesi keamanan tidak sah. Masuk kembali.'});
  const raw=await req.text();if(raw.length>240000)return respond(400,{error:'Permintaan terlalu besar.'});
  let b;try{b=JSON.parse(raw);}catch{return respond(400,{error:'Permintaan tidak valid.'});}
  if(!b||typeof b!=='object')return respond(400,{error:'Permintaan tidak valid.'});
  if(['social_oauth_start','social_oauth_complete','social_oauth_config_save'].includes(b.action)){
   if(origin!=='https://studio.ootd.web.id')return respond(403,{error:'oauth_origin_invalid'});
   try{return respond(200,await socialOAuthAction(db,b,user.data.user.id,token,validate));}catch(e){const code=e instanceof Error&&/^(?:oauth_[a-z0-9_]+|threads_[a-z0-9_]+|pinterest_[a-z0-9_]+)$/.test(e.message)&&e.message.length<=80?e.message:'oauth_request_failed';console.warn(JSON.stringify({event:'social_oauth_rejected',action:b.action,code}));return respond(400,{error:code});}
  }
  if(b.action==='instagram_product_tag_probe'){
   if(origin!=='https://studio.ootd.web.id'&&origin!=='http://127.0.0.1:4173')return respond(403,{error:'origin_invalid'});
   const current=await db.from('ootd_social_connection').select('revision,state').eq('id',true).single();
   if(current.error||current.data?.state!=='valid')return respond(409,{error:'Koneksi Meta belum valid.'});
   const saved=await db.rpc('ootd_social_read_secret');
   if(saved.error||!saved.data?.value||saved.data.revision!==current.data.revision)return respond(409,{error:'Koneksi Meta berubah; ulangi pemeriksaan.'});
   const v=await validate(JSON.parse(saved.data.value));
   const report=await probeInstagramProductTags(v.scopes,IG,async(path,params)=>{
    const u=new URL(path,GRAPH);for(const [k,value] of Object.entries(params))u.searchParams.set(k,value);
    const r=await fetch(u,{method:'GET',headers:{Authorization:'Bearer '+v.credentials.token},signal:AbortSignal.timeout(8000),redirect:'error'});
    return {status:r.status,payload:await r.json().catch(()=>null)};
   });
   const latest=await db.from('ootd_social_connection').select('revision,state').eq('id',true).single();
   if(latest.error||latest.data?.revision!==current.data.revision||latest.data?.state!=='valid')return respond(409,{error:'Koneksi berubah; ulangi pemeriksaan.'});
   return respond(200,report);
  }
  if(b.action==='meta_capability_probe'){
   if(origin!=='https://studio.ootd.web.id'&&origin!=='http://127.0.0.1:4173')return respond(403,{error:'origin_invalid'});
   const current=await db.from('ootd_social_connection').select('revision,state').eq('id',true).single();
   if(current.error||current.data.state!=='valid')return respond(409,{error:'Koneksi Meta belum valid.'});
   const saved=await db.rpc('ootd_social_read_secret');if(saved.error||!saved.data?.value)return respond(409,{error:'Koneksi Meta belum tersedia.'});
   const v=await validate(JSON.parse(saved.data.value));
   const samples=await Promise.all(['facebook_reels','facebook_text','facebook_feed','instagram_reels','instagram_feed'].map(platform=>db.from('ootd_social_publications').select('platform,remote_id').eq('platform',platform).eq('state','published').not('remote_id','is',null).gte('published_at',new Date(Date.now()-30*86400000).toISOString()).order('published_at',{ascending:false}).limit(1)));
   if(samples.some(x=>x.error))return respond(503,{error:'Catatan publikasi belum tersedia.'});
   const report=await probeMetaCapabilities(v.scopes,PAGE,IG,samples.flatMap(x=>x.data??[]),async(path,params)=>{
    const u=new URL(path,GRAPH);for(const [k,value] of Object.entries(params))u.searchParams.set(k,value);
    const r=await fetch(u,{method:'GET',headers:{Authorization:'Bearer '+v.credentials.token},signal:AbortSignal.timeout(8000),redirect:'error'});
    return {status:r.status,payload:await r.json().catch(()=>null)};
   });
   const latest=await db.from('ootd_social_connection').select('revision,state').eq('id',true).single();
   if(latest.error||latest.data.revision!==current.data.revision||latest.data.state!=='valid')return respond(409,{error:'Koneksi berubah; ulangi pemeriksaan.'});
   return respond(200,report);
  }
  if(b.action==='meta_engagement_sample'){
   if(!isoDate(b.start)||!isoDate(b.end)||b.start>b.end||b.end>new Date(Date.now()+7*3600000).toISOString().slice(0,10)||Date.parse(b.end)-Date.parse(b.start)>89*86400000||Date.parse(b.start)<Date.now()-366*86400000)return respond(400,{error:'Rentang tanggal tidak valid.'});
   const [fb,ig]=await Promise.all(['facebook_%','instagram_%'].map(pattern=>db.from('ootd_social_publications').select('queue_id,platform,slot,published_at,remote_id').eq('state','published').like('platform',pattern).gte('slot',b.start+'T00:00:00+07:00').lt('slot',datePlus(b.end,1)+'T00:00:00+07:00').not('remote_id','is',null).order('slot',{ascending:false}).limit(5)));
   if(fb.error||ig.error)return respond(503,{error:'Catatan publikasi belum tersedia.'});
   const rows=[...(fb.data??[]),...(ig.data??[])];
   if(!rows.length)return respond(200,{rows:[],as_of:new Date().toISOString()});
   const saved=await db.rpc('ootd_social_read_secret');if(saved.error||!saved.data?.value)return respond(409,{error:'Koneksi Meta belum tersedia.'});
   const v=await validate(JSON.parse(saved.data.value));
   const results=[];
   // Bounded waves, no automatic polling. Never accept arbitrary remote IDs from the caller.
   for(let i=0;i<rows.length;i+=3)results.push(...await Promise.all(rows.slice(i,i+3).map(row=>readEngagement(row,v.scopes,(path,params)=>graph(path,v.credentials.token,params)))));
   return respond(200,{rows:results,as_of:new Date().toISOString()});
  }
  if(b.action==='message_setup')return respond(200,await messageSetup(db,messageCallback));
  if(b.action==='message_status'||b.action==='message_save'){
   if(b.action==='message_save'){
    if(!['facebook','instagram'].includes(b.provider)||!['off','review','auto'].includes(b.mode)||!Number.isSafeInteger(b.revision))return respond(400,{error:'Pengaturan pesan tidak valid.'});
    if(b.mode==='auto'){
     const current=await db.from('ootd_social_connection').select('revision').eq('id',true).single();if(current.error)return respond(409,{error:'Koneksi belum tersedia.'});
     const a=await authorizeMessages(current.data.revision,b.provider);if(!messageScopes[b.provider].every(x=>a.scopes.includes(x)))return respond(409,{error:'Izin pesan belum lengkap.'});
    }
    const saved=await db.rpc('ootd_message_save',{p_provider:b.provider,p_mode:b.mode,p_expected:b.revision});if(saved.error||saved.data!==true)return respond(409,{error:'Verifikasi webhook dan kirim pesan uji sebelum mengaktifkan Auto Chat.'});
   }
   return respond(200,await messageStatus(db));
  }
  if(b.action==='comment_status'||b.action==='comment_save'){
   if(b.action==='comment_save'){
    if(!['facebook','instagram','threads'].includes(b.provider)||!['off','review','auto'].includes(b.mode)||!Number.isSafeInteger(b.revision))return respond(400,{error:'Pengaturan komentar tidak valid.'});
    const saved=await db.rpc('ootd_comment_save',{p_provider:b.provider,p_mode:b.mode,p_expected:b.revision});
    if(saved.error||saved.data!==true)return respond(409,{error:'Jalankan mode Tinjau dan verifikasi izin sebelum mengaktifkan balasan otomatis, atau muat ulang pengaturan.'});
   }
   return respond(200,await commentStatus(db));
  }
  if(b.action==='social_health_check'){
   if(b.provider!=='meta'&&b.provider!=='threads')return respond(400,{error:'health_provider_invalid'});
   const p=b.provider as HealthProvider;const started=await db.rpc('ootd_social_health_start',{p_provider:p});
   if(started.error||!started.data)return respond(409,{error:'health_busy'});
   if(!await healthCheck(started.data))return respond(409,{error:'health_revision_changed'});
   return respond(200,{...p==='meta'?await snapshot():await threadsAction(db,{action:'threads_status'}),oauth_config:await oauthPublicConfig(db,p),health:await healthStatus(p)});
  }
  if(b.action==='pinterest_trial_preview'||b.action==='pinterest_trial_send'){
   if(env('OOTD_PINTEREST_STANDARD_ACCESS')==='true')return respond(409,{error:'Mode Pin Uji hanya tersedia sebelum jadwal Standard diaktifkan.'});
   const sandboxToken=env('OOTD_PINTEREST_SANDBOX_TOKEN').trim();
   if(!sandboxToken)return respond(409,{error:'Secret Sandbox belum terbaca: OOTD_PINTEREST_SANDBOX_TOKEN.'});
   const sending=b.action==='pinterest_trial_send';
   if(sending&&(typeof b.image_id!=='string'||!uuid(b.image_id)))
    return respond(400,{error:'Buka ulang pratinjau Pin Uji.'});
   const sandboxApi='https://api-sandbox.pinterest.com/v5';
   const sandboxHeaders={Authorization:'Bearer '+sandboxToken};
   const boardName='OOTD Studio Pin Uji';
   const validBoard=(v:unknown):v is {id:string;name:string}=>{
    const item=v as {id?:unknown;name?:unknown}|null;
    return typeof item?.id==='string'&&/^[0-9]{1,32}$/.test(item.id)&&typeof item.name==='string';
   };
   const boardReadError=(status?:number)=>status===401?'Pinterest Sandbox menolak token. Periksa token dan masa berlakunya.':
    status===403?'Pinterest Sandbox menolak akses board. Periksa izin boards:read.':'Daftar board Sandbox gagal dimuat. Coba lagi.';
   const boardDeadline=AbortSignal.timeout(12000);
   const readSandbox=async(path:string)=>fetch(sandboxApi+path,{headers:sandboxHeaders,redirect:'error',signal:boardDeadline}).catch(()=>null);
   let board:{id:string;name:string}|null=null;
   // Keep a valid explicit destination, otherwise find the dedicated Sandbox board.
   const configuredId=env('OOTD_PINTEREST_SANDBOX_BOARD_ID').trim();
   if(/^[0-9]{1,32}$/.test(configuredId)){
    const result=await readSandbox('/boards/'+configuredId);
    if(result?.ok){
     const item=await result.json().catch(()=>null);
     if(!validBoard(item)||item.id!==configuredId)return respond(502,{error:'Respons board Sandbox tidak valid.'});
     board=item;
    }else if(result?.status!==404)return respond(502,{error:boardReadError(result?.status)});
   }
   if(!board){
    let bookmark='';
    const seen=new Set<string>();
    for(let page=0;page<12;page++){
     const params=new URLSearchParams({page_size:'250'});
     if(bookmark)params.set('bookmark',bookmark);
     const result=await readSandbox('/boards?'+params);
     if(!result?.ok)return respond(502,{error:boardReadError(result?.status)});
     const data=await result.json().catch(()=>null);
     if(!Array.isArray(data?.items))return respond(502,{error:'Respons daftar board Sandbox tidak valid.'});
     board=data.items.find((item:unknown)=>validBoard(item)&&item.name===boardName)??null;
     if(board||!data.bookmark)break;
     if(typeof data.bookmark!=='string'||seen.has(data.bookmark)||page===11)
      return respond(502,{error:'Daftar board Sandbox belum selesai diperiksa. Coba lagi.'});
     bookmark=data.bookmark;
     seen.add(bookmark);
    }
   }
   let boardId=board?.id;
   const previewDestination=boardId??'create-sandbox-board';
   if(sending&&b.revision!==previewDestination)return respond(409,{error:'Board Sandbox berubah. Buka ulang pratinjau Pin Uji.'});
   let images=db.from('product_images').select('id,url,products!inner(name,status,deleted_at)').like('alt','Visual AI:%')
    .eq('products.status','active').is('products.deleted_at',null);
   if(sending)images=images.eq('id',b.image_id);
   const image=await images.order('id').limit(1).maybeSingle();
   if(image.error||!image.data)return respond(409,{error:'Belum ada foto editorial AI dari produk aktif.'});
   const item=image.data;
   const product=(Array.isArray(item.products)?item.products[0]:item.products) as {name:string}|null;
   if(!product?.name)return respond(409,{error:'Produk tidak tersedia.'});
   const signed=await db.storage.from('fashion-images').createSignedUrl(item.url,600);
   if(signed.error||!signed.data?.signedUrl)return respond(409,{error:'Foto produk tidak tersedia.'});
   const title=('Inspirasi '+product.name).slice(0,100);
   if(!sending)return respond(200,{image_id:item.id,image_url:signed.data.signedUrl,title,board:board?.name??boardName+' (dibuat saat dikirim)',revision:previewDestination});
   if(!boardId){
    const created=await fetch(sandboxApi+'/boards',{
     method:'POST',headers:{...sandboxHeaders,'Content-Type':'application/json'},redirect:'error',signal:AbortSignal.timeout(10000),
     body:JSON.stringify({name:boardName,privacy:'PUBLIC'})
    }).catch(()=>null);
    if(!created?.ok)return respond(502,{error:created?.status===403?'Sandbox menolak pembuatan board. Gunakan token dengan izin boards:write.':'Board uji belum terkonfirmasi. Buka ulang pratinjau sebelum mencoba lagi.'});
    const item=await created.json().catch(()=>null);
    if(!validBoard(item))return respond(502,{error:'Board uji belum terkonfirmasi. Buka ulang pratinjau sebelum mencoba lagi.'});
    boardId=item.id;
   }
   let upstream:Response;
   try{
    upstream=await fetch('https://api-sandbox.pinterest.com/v5/pins',{
     method:'POST',redirect:'error',signal:AbortSignal.timeout(18000),
     headers:{Authorization:'Bearer '+sandboxToken,'Content-Type':'application/json'},
     body:JSON.stringify({board_id:boardId,title,alt_text:product.name.slice(0,500),
      media_source:{source_type:'image_url',url:signed.data.signedUrl}})
    });
   }catch{return respond(502,{error:'Hasil kirim belum pasti. Cek Pinterest sebelum mencoba lagi.'});}
   if(!upstream.ok){
    const details=await upstream.json().catch(()=>null);
    const code=typeof details?.code==='number'&&Number.isSafeInteger(details.code)?details.code:null;
    console.warn(JSON.stringify({event:'pinterest_sandbox_pin_rejected',status:upstream.status,code}));
    return respond(502,{error:upstream.status>=500?'Hasil kirim belum pasti. Cek Pinterest sebelum mencoba lagi.':upstream.status===403?'Sandbox menolak pembuatan Pin. Periksa izin pins:write pada token Sandbox.':'Pinterest Sandbox menolak Pin Uji ('+upstream.status+').'});
   }
   const pin=await upstream.json().catch(()=>null);
   if(!pin||(typeof pin.id!=='string'||!/^[0-9]{1,32}$/.test(pin.id)))return respond(502,{error:'Hasil kirim belum pasti. Cek Pinterest sebelum mencoba lagi.'});
   return respond(200,{url:'https://www.pinterest.com/pin/'+pin.id+'/'});
  }
  if(b.action==='pinterest_boards'||b.action==='pinterest_board_save'){
   const session=await db.rpc('ootd_pinterest_board_session');
   if(session.error||!session.data?.token)return respond(409,{error:'Hubungkan ulang Pinterest sebelum memilih board.'});
   const saving=b.action==='pinterest_board_save';
   const validBoardId=(v:unknown):v is string=>typeof v==='string'&&/^[0-9]{1,32}$/.test(v);
   const publicBoard=(v:any)=>v?.privacy==='PUBLIC'&&validBoardId(v.id)&&typeof v.name==='string'&&v.name.length>0&&v.name.length<=250;
   // A short-lived receipt attests to the public board seen in this connection's list.
   const encoder=new TextEncoder();
   const signingKey=await crypto.subtle.importKey('raw',encoder.encode(session.data.token),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);
   const receiptBody=(id:string,name:string,expires:number)=>encoder.encode(JSON.stringify(['ootd-pinterest-board-v1',session.data.revision,id,name,expires]));
   const verifyBoard=async(id:string,proof:unknown)=>{
    if(!proof||typeof proof!=='object')return null;
    const {name,expires,signature}=proof as Record<string,unknown>;
    if(typeof name!=='string'||!name.length||name.length>250||typeof expires!=='number'||!Number.isSafeInteger(expires)
      ||expires<=Date.now()||expires>Date.now()+300_000||typeof signature!=='string'||!/^[A-Za-z0-9+/]{43}=$/.test(signature))return null;
    const bytes=Uint8Array.from(atob(signature),v=>v.charCodeAt(0));
    return await crypto.subtle.verify('HMAC',signingKey,bytes,receiptBody(id,name,expires))?{id,name,privacy:'PUBLIC'}:null;
   };
   const getBoardData=async(path:string,params?:URLSearchParams)=>{
    const u=new URL('https://api.pinterest.com/v5/boards'+path);
    if(params)u.search=params.toString();
    const upstream=await fetch(u,{headers:{Authorization:'Bearer '+session.data.token},redirect:'error',signal:AbortSignal.timeout(12000)});
    return upstream.ok?await upstream.json():null;
   };
   if(!saving){
    const params=new URLSearchParams({page_size:'100'});
    if(typeof b.bookmark==='string'&&b.bookmark.length<=4096&&b.bookmark)params.set('bookmark',b.bookmark);
    const result=await getBoardData('',params);
    if(!result)return respond(502,{error:'Pinterest tidak dapat memuat board. Periksa kembali koneksi akun.'});
    const expires=Date.now()+300_000;
    const boards=Array.isArray(result.items)?await Promise.all(result.items.filter(publicBoard).map(async({id,name}:{id:string;name:string})=>{
     const signature=await crypto.subtle.sign('HMAC',signingKey,receiptBody(id,name,expires));
     return {id,name,proof:{name,expires,signature:btoa(String.fromCharCode(...new Uint8Array(signature)))}};
    })):[];
    return respond(200,{boards,bookmark:typeof result.bookmark==='string'?result.bookmark:null});
   }
   if(!validBoardId(b.board_id)||!validBoardId(b.affiliate_board_id)||b.board_id===b.affiliate_board_id)
    return respond(400,{error:'Pilih dua board publik yang berbeda.'});
   const resolveBoard=async(id:string,proof:unknown)=>await verifyBoard(id,proof)??await getBoardData('/'+id);
   const [social,affiliate]=await Promise.all([resolveBoard(b.board_id,b.board_proof),resolveBoard(b.affiliate_board_id,b.affiliate_board_proof)]);
   if(!publicBoard(social)||social.id!==b.board_id||!publicBoard(affiliate)||affiliate.id!==b.affiliate_board_id)
    return respond(400,{error:'Kedua board harus publik dan bisa diakses dari akun Pinterest ini.'});
   const saved=await db.from('ootd_pinterest_connection').update({
    board_id:social.id,board_name:social.name,affiliate_board_id:affiliate.id,affiliate_board_name:affiliate.name,revision:session.data.revision+1
   }).eq('id',true).eq('revision',session.data.revision).select('board_id,board_name,affiliate_board_id,affiliate_board_name').maybeSingle();
   if(saved.error||!saved.data)return respond(409,{error:'Koneksi Pinterest berubah. Muat ulang daftar board.'});
   return respond(200,saved.data);
  }
  if(b.action==='pinterest_schedule_save'){
   if(typeof b.enabled!=='boolean')return respond(400,{error:'Pengaturan jadwal tidak valid.'});
   // Public publishing is enabled only after Pinterest grants Standard access.
   if(b.enabled&&env('OOTD_PINTEREST_STANDARD_ACCESS')!=='true')return respond(409,{error:'Aktifkan akses Standard Pinterest untuk menerbitkan Pin publik.'});
   let update=db.from('ootd_pinterest_connection').update({publishing_enabled:b.enabled}).eq('id',true);
   if(b.enabled)update=update.eq('state','valid').not('board_id','is',null).not('affiliate_board_id','is',null).gt('expires_at',new Date().toISOString());
   const saved=await update.select('id').maybeSingle();
   if(saved.error||!saved.data)return respond(409,{error:'Pilih dua board publik dan pastikan akun Pinterest terhubung.'});
   return respond(200,{saved:true});
  }
  if(b.action==='pinterest_status'){const c=await db.from('ootd_pinterest_connection').select('state,username,account_type,expires_at,checked_at,board_id,board_name,affiliate_board_id,affiliate_board_name,publishing_enabled').eq('id',true).single();if(c.error)throw Error('pinterest_status_failed');const slots=await db.from('ootd_pinterest_slots').select('at_time,stage,label').order('at_time');if(slots.error)throw Error('pinterest_schedule_failed');return respond(200,{connection:c.data,slots:slots.data,standard_ready:env('OOTD_PINTEREST_STANDARD_ACCESS')==='true',oauth_config:await oauthPublicConfig(db,'pinterest')});}
  if(b.action==='pinterest_disconnect'){const c=await db.from('ootd_pinterest_connection').select('revision,secret_id').eq('id',true).single();if(c.error)throw Error('pinterest_status_failed');const saved=await db.rpc('ootd_pinterest_disconnect',{p_expected:c.data.revision});if(saved.error||saved.data!==true)throw Error('pinterest_connection_changed');return respond(200,{connection:{state:'disconnected'},oauth_config:await oauthPublicConfig(db,'pinterest')});}
  if(b.action==='threads_status'){const snapshot=await threadsAction(db,b);return respond(200,{...snapshot,oauth_config:await oauthPublicConfig(db,'threads'),health:await healthStatus('threads')});}
  if(typeof b.action==='string'&&b.action.startsWith('threads_')){try{return respond(200,await threadsAction(db,b));}catch(e){return respond(400,{error:e instanceof Error&&/^[a-z0-9_]{1,80}$/.test(e.message)?e.message:'threads_request_failed'});}}
  if(['facebook_editorial_status','facebook_editorial_save','instagram_editorial_status','instagram_editorial_save'].includes(b.action)){
   const instagram=b.action.startsWith('instagram_');const prefix=instagram?'ootd_instagram_editorial':'ootd_facebook_editorial';
   if(!isoDate(b.date))return respond(400,{error:'Tanggal tidak valid.'});
   if(b.action.endsWith('_save')){
    if(typeof b.enabled!=='boolean'||!Array.isArray(b.times)||!Number.isSafeInteger(b.revision))return respond(400,{error:'Periksa jadwal branding.'});
    const saved=await db.rpc(prefix+'_save',{active:b.enabled,slots:b.times,expected:b.revision});
    if(saved.error||saved.data!==true)return respond(409,{error:'Jadwal tidak valid atau telah berubah.'});
   }
   const report=await db.rpc(prefix+'_status',{day:b.date});
   if(report.error)return respond(503,{error:'Branding belum tersedia.'});
   if(instagram&&Array.isArray(report.data?.queue)){
    for(const row of report.data.queue){if(row.media_ready&&uuid(row.queue_id)){const path=row.media_path??row.queue_id+'.jpg';if(typeof path!=='string'||!(path===row.queue_id+'.jpg'||(path.startsWith(row.queue_id+'/')&&/^[a-f0-9-]{36}\/[a-f0-9-]{36}\.jpg$/.test(path))))continue;const signed=await db.storage.from('ootd-instagram-editorial').createSignedUrl(path,300);row.preview_url=signed.data?.signedUrl??null;}}
   }
   return respond(200,report.data);
  }
  if(b.action==='save_market'){
   const v=b.settings,allowedFields=['price','title','description','variants'];
   if(!v||typeof v.enabled!=='boolean'||!Number.isInteger(v.min_age_days)||v.min_age_days<1||v.min_age_days>365||!Number.isInteger(v.interval_days)||v.interval_days<1||v.interval_days>365||typeof v.run_time!=='string'||!/^([01]\d|2[0-3]):[0-5]\d$/.test(v.run_time)||!['automatic','review'].includes(v.mode)||!Array.isArray(v.fields)||!v.fields.length||v.fields.length>5||new Set(v.fields).size!==v.fields.length||v.fields.some((x:unknown)=>typeof x!=='string'||!allowedFields.includes(x))||!Number.isSafeInteger(v.revision)||v.revision<0)return respond(400,{error:'Periksa pengaturan sinkronisasi.'});
   const saved=await db.from('ootd_market_settings').update({enabled:v.enabled,min_age_days:v.min_age_days,interval_days:v.interval_days,run_time:v.run_time,mode:v.mode,fields:v.fields}).eq('id',true).eq('revision',v.revision).select('id').maybeSingle();
   if(saved.error)throw Error('Pengaturan sinkronisasi gagal disimpan.');if(!saved.data)return respond(409,{error:'Pengaturan berubah. Muat ulang sebelum menyimpan.'});
   return respond(200,await snapshot());
  }
  if(b.action==='queue_date'){
   if(!isoDate(b.date))return respond(400,{error:'Tanggal tidak valid.'});
   return respond(200,{queue:await queueForDate(b.date)});
  }
  if(b.action==='status')return respond(200,{...await snapshot(),oauth_config:await oauthPublicConfig(db,'meta'),health:await healthStatus('meta')});
  if(b.action==='save_publish'){
   if(typeof b.enabled!=='boolean')return respond(400,{error:'Pengaturan publikasi tidak valid.'});
   // Deployment gate is independent from the owner setting. An unverified worker
   // must never turn on live publication, even if the admin enables drafts.
   if(b.enabled&&env('OOTD_SOCIAL_PUBLISH_READY')!=='true')return respond(409,{error:'Publisher belum lolos verifikasi produksi.'});
   const current=await db.from('ootd_social_publish_control').select('enabled_since').eq('id',true).single();
   if(current.error)throw Error('Pengaturan publikasi gagal dimuat.');
   const desired=b.enabled?(current.data.enabled_since??new Date().toISOString()):null;
   let query=db.from('ootd_social_publish_control').update({enabled_since:desired}).eq('id',true);
   query=current.data.enabled_since===null?query.is('enabled_since',null):query.eq('enabled_since',current.data.enabled_since);
   const saved=await query.select('id').maybeSingle();
   if(saved.error||!saved.data)return respond(409,{error:'Pengaturan berubah. Muat ulang.'});
   return respond(200,await snapshot());
  }
  if(b.action==='prepare'){
   const r=await db.rpc('ootd_social_prepare_upcoming');if(r.error)throw Error('Draf belum dapat disiapkan.');return respond(200,await snapshot());
  }
  if(b.action==='connect'){
   const c={token:typeof b.token==='string'?b.token.trim():'',appSecret:typeof b.appSecret==='string'?b.appSecret.trim():''};
   if(!/^[A-Za-z0-9_-]{30,10000}$/.test(c.token)||! /^[a-f0-9]{32}$/i.test(c.appSecret))return respond(400,{error:'Periksa Page Access Token dan App Secret.'});
   const current=await db.from('ootd_social_connection').select('revision').eq('id',true).single();if(current.error)throw Error('Koneksi gagal diperiksa.');
   const {verified,credentials}=await validate(c);
   const store=await db.rpc('ootd_social_oauth_store_meta',{p_value:JSON.stringify(credentials),p_metadata:verified,p_expected:current.data.revision});if(store.error||store.data!==true)throw Error('Koneksi berubah. Coba lagi.');
   await event('token_saved');return respond(200,await snapshot());
  }
  if(b.action==='check'){
   const saved=await db.rpc('ootd_social_read_secret');if(saved.error||!saved.data)return respond(400,{error:'Belum ada token tersimpan.'});
   let verified:Connection;
   try{verified=(await validate(JSON.parse(saved.data.value))).verified;}catch(e){verified={state:e instanceof InvalidToken?'invalid':'unknown',page_name:null,instagram_username:null,expires_at:null,data_expires_at:null,checked_at:new Date().toISOString()};}
   const update=await db.from('ootd_social_connection').update(verified).eq('id',true).eq('revision',saved.data.revision).select('id').maybeSingle();if(update.error||!update.data)return respond(409,{error:'Token telah berubah. Periksa kembali.'});
   await event('token_checked');return respond(200,await snapshot());
  }
  if(b.action==='disconnect'){
   const r=await db.rpc('ootd_social_store_secret',{value:null,metadata:null});if(r.error)throw Error('Koneksi gagal diputus.');
   await event('disconnected');return respond(200,await snapshot());
  }
  if(b.action==='save_calendar'){
   const problem=calendarError(b.calendar);
   if(problem||typeof b.enabled!=='boolean'||!['stored','catalog'].includes(b.caption_mode)||typeof b.version!=='string'||!Number.isFinite(Date.parse(b.version)))return respond(400,{error:problem||'Pengaturan kalender tidak valid. Muat ulang.'});
   const r=await db.from('ootd_social_settings').update({calendar:b.calendar,enabled:b.enabled,caption_mode:b.caption_mode,updated_at:new Date().toISOString()}).eq('id',true).eq('updated_at',b.version).select('id').maybeSingle();
   if(r.error)return respond(400,{error:'Kalender gagal disimpan.'});if(!r.data)return respond(409,{error:'Jadwal telah diubah. Muat ulang sebelum menyimpan.'});
   await event('schedule_saved');const prepare=await db.rpc('ootd_social_prepare_upcoming');if(prepare.error)console.warn('social: preparation deferred');return respond(200,await snapshot());
  }
  if(b.action==='save'){
   const s=b.settings;
   const unique=(a:unknown)=>Array.isArray(a)&&new Set(a).size===a.length;
   if(!s||typeof s.enabled!=='boolean'||!unique(s.platforms)||s.platforms.length<1||s.platforms.length>4||!s.platforms.every((v:unknown)=>platforms.includes(String(v)))||!unique(s.days)||s.days.length<1||s.days.length>7||!s.days.every((v:unknown)=>Number.isInteger(v)&&Number(v)>=1&&Number(v)<=7)||!unique(s.times)||s.times.length<1||s.times.length>5||!s.times.every((v:unknown)=>typeof v==='string'&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(v))||!['stored','catalog'].includes(s.caption_mode))return respond(400,{error:'Periksa platform, hari dan jam jadwal.'});
   const r=await db.from('ootd_social_settings').update({enabled:s.enabled,platforms:s.platforms,days:s.days,times:s.times,caption_mode:s.caption_mode,updated_at:new Date().toISOString()}).eq('id',true).is('calendar',null).select('id').maybeSingle();if(r.error)throw Error('Jadwal gagal disimpan.');if(!r.data)return respond(409,{error:'Kalender baru sudah aktif. Muat ulang Studio.'});
   await event('schedule_saved');return respond(200,await snapshot());
  }
  if(b.action==='reschedule_draft'||b.action==='archive_draft'){
   if(typeof b.id!=='string'||!uuid(b.id)||!Number.isSafeInteger(b.revision)||b.revision<0)return respond(400,{error:'Draf atau versi tidak valid.'});
   if(b.action==='reschedule_draft'&&(typeof b.slot!=='string'||!/^20\d{2}-\d{2}-\d{2}T\d{2}:\d{2}:00\+07:00$/.test(b.slot)||!Number.isFinite(Date.parse(b.slot))))return respond(400,{error:'Periksa tanggal dan jam WIB.'});
   const r=await db.rpc('ootd_social_lifecycle',{target:b.id,expected_revision:b.revision,operation:b.action==='archive_draft'?'archive':'reschedule',new_slot:b.action==='reschedule_draft'?b.slot:null});
   if(r.error)throw Error('Perubahan jadwal gagal.');
   const errors:Record<string,string>={not_found:'Draf tidak ditemukan.',conflict:'Draf telah berubah. Muat ulang.',not_overdue:'Tindakan ini untuk draf yang lewat jadwal.',slot_invalid:'Pilih waktu mendatang dalam 90 hari.',slot_used:'Slot platform ini sudah terisi, termasuk slot yang dihapus.',schedule_changed:'Pilih waktu yang sesuai kalender, platform, jenis dan produk draf.',cooldown:'Produk masih dalam jeda platform pada waktu tersebut.',product_changed:'Produk atau link afiliasi berubah.',caption_invalid:'Periksa caption draf.',media_invalid:'Media tidak sesuai produk atau jenis konten.',media_used:'Media sudah digunakan draf lain pada platform ini.'};
   if(r.data!=='ok')return respond(409,{error:errors[String(r.data)]??'Perubahan ditolak.'});
   return respond(200,await snapshot());
  }
  if(b.action==='draft_media'){
   if(typeof b.id!=='string'||!uuid(b.id))return respond(400,{error:'Draf tidak valid.'});
   const q=await db.from('ootd_social_queue').select('product_id,state,content_kind,platform,affiliate_url').eq('id',b.id).neq('state','deleted').maybeSingle();
   if(q.error||!q.data?.product_id)return respond(404,{error:'Draf tidak ditemukan.'});
   const [p,i]=await Promise.all([db.from('products').select('video_paths,video_path,affiliate_url').eq('id',q.data.product_id).eq('status','active').is('deleted_at',null).maybeSingle(),db.from('product_images').select('url,position,alt').eq('product_id',q.data.product_id).order('position',{ascending:true}).limit(10)]);
   if(p.error||i.error||!p.data)return respond(409,{error:'Produk tidak lagi aktif.'});
   const kind=q.data.content_kind??(q.data.platform.endsWith('_reels')?'reels':'photo');
   const variants=kind==='stories'?await db.rpc('ootd_cover_social_media',{target:q.data.product_id,kind}):{data:[],error:null};if(variants.error)throw Error('Media AI belum tersedia.');
   const photos=(i.data??[]).filter(x=>kind==='stories'||String(x.alt??'').startsWith('Visual AI: Lookbook · ')).map(x=>x.url).filter((x):x is string=>typeof x==='string'&&x.startsWith(q.data!.product_id+'/')&&x.endsWith('-1080.webp'));
   const videos=((p.data.video_paths?.length?p.data.video_paths:p.data.video_path?[p.data.video_path]:[]) as string[]).filter(x=>x.startsWith(q.data!.product_id+'/'));
   photos.push(...(Array.isArray(variants.data)?variants.data:[]));
   const entries=[...(['photo','multi','stories'].includes(kind)?photos.map(path=>({path,type:'photo',bucket:'fashion-images'})):[]),...(['reels','stories'].includes(kind)?videos.map(path=>({path,type:'video',bucket:'product-videos'})):[])];
   const media=await Promise.all(entries.map(async({path,type,bucket})=>{const signed=await db.storage.from(bucket).createSignedUrl(path,300);return {path,type,url:signed.data?.signedUrl??null};}));
   return respond(200,{media,link_current:p.data.affiliate_url===q.data.affiliate_url});
  }
  if(['edit_draft','delete_draft','restore_draft','skip'].includes(b.action)){
   if(typeof b.id!=='string'||!uuid(b.id)||!Number.isSafeInteger(b.revision)||b.revision<0)return respond(400,{error:'Draf atau versi tidak valid. Muat ulang.'});
   const operation=b.action==='skip'?'skip':b.action.replace('_draft','');
   if(operation==='edit'&&(typeof b.caption!=='string'||b.caption.length>2000||!Array.isArray(b.media_paths)||b.media_paths.length>10||!b.media_paths.every((v:unknown)=>typeof v==='string'&&v.length<=512)))return respond(400,{error:'Periksa caption dan media.'});
   const r=await db.rpc('ootd_social_mutate_draft',{target:b.id,expected_revision:b.revision,operation,new_caption:operation==='edit'?b.caption:null,new_media:operation==='edit'?b.media_paths:null});
   if(r.error)throw Error('Draf gagal diubah.');
   const errors:Record<string,string>={not_found:'Draf tidak ditemukan.',conflict:'Draf sudah berubah atau waktu jadwal telah lewat. Muat ulang.',schedule_changed:'Jadwal berubah atau automasi nonaktif.',product_changed:'Produk atau link afiliasi berubah. Periksa jadwal.',caption_invalid:'Caption wajib diisi, maksimal 1.800 karakter, tanpa URL tambahan.',media_invalid:'Media tidak cocok dengan jenis konten atau produk.',media_used:'Media ini sudah digunakan pada platform yang sama.'};
   if(r.data!=='ok')return respond(409,{error:errors[String(r.data)]??'Perubahan draf ditolak.'});
   return respond(200,await snapshot());
  }
  return respond(400,{error:'Tindakan tidak dikenal.'});
 }catch(e){return respond(e instanceof InvalidToken?400:503,{error:e instanceof InvalidToken?e.message:'Automasi belum dapat diproses. Coba lagi.'});}
});

async function publishJournal(ticket:string){
 const table='ootd_journal_social';
 const claim=await db.from(table).update({state:'preparing',touched:new Date().toISOString()})
  .eq('ticket',ticket).eq('state','pending').gt('touched',new Date(Date.now()-120000).toISOString())
  .select('article_id,channel').maybeSingle();
 if(!claim.data||claim.error)return false;
 const {article_id,channel}=claim.data;
 let sending=false,asset='';
 try{
  const read=async()=>{const r=await db.from('ootd_journal_articles').select('slug,title,excerpt,revision')
   .eq('id',article_id).eq('status','published').lte('published_at',new Date().toISOString()).single();
   if(r.error||!r.data)throw Error('unpublished');return r.data;};
  const a=await read(),text=channel==='instagram_story'?'':journalCaption(a.slug,a.excerpt);
  let send:()=>Promise<string>;
  if(channel==='threads')send=await prepareJournalThread(db,text);
  else{
   const saved=await db.rpc('ootd_social_read_secret');
   if(saved.error||!saved.data?.value)throw Error('connection_unavailable');
   const checked=await validate(JSON.parse(saved.data.value));
   const api=transport(GRAPH,checked.credentials.token);
   if(channel==='instagram_story'){
    if(!['instagram_basic','instagram_content_publish'].every(scope=>checked.scopes.includes(scope)))throw Error('missing_scope');
    const image=storyImage(a.title,a.excerpt);
    const bucket=db.storage.from('ootd-story-media');
    const path='journal/'+article_id+'/'+crypto.randomUUID()+'.jpg';
    const uploaded=await bucket.upload(path,image,{contentType:'image/jpeg',cacheControl:'300',upsert:false});
    if(uploaded.error)throw Error('story_upload');
    asset=path;
    const signed=await bucket.createSignedUrl(path,900);
    if(signed.error||!signed.data?.signedUrl)throw Error('story_sign');
    send=await prepareInstagramStory(api,IG,signed.data.signedUrl,'photo');
   }else if(channel==='facebook'){
    if(!checked.scopes.includes('pages_manage_posts'))throw Error('missing_scope');
    send=async()=>String((await api.post(PAGE+'/feed',{message:text})).id??'');
   }else throw Error('unknown_channel');
  }
  if((await read()).revision!==a.revision)throw Error('article_changed');
  const gate=await db.from(table).update({state:'sending',touched:new Date().toISOString()})
   .eq('ticket',ticket).eq('state','preparing').select('channel').maybeSingle();
  if(gate.error||!gate.data)return false;
  sending=true;
  const remote=await send();
  if(!/^[0-9_]+$/.test(remote))throw Error('missing_receipt');
  const done=await db.from(table).update({state:'published',ticket:null,remote_id:remote,touched:new Date().toISOString()})
   .eq('ticket',ticket).eq('state','sending');
  if(done.error)throw Error('receipt_failed');
  return true;
 }catch{
  // Retry only preparation. A lost response to a public POST cannot safely be replayed.
  if(sending)await db.from(table).update({state:'uncertain',ticket:null}).eq('ticket',ticket).eq('state','sending');
  return false;
 }finally{
  if(asset)try{
   const cleanup=await db.storage.from('ootd-story-media').remove([asset]);
   if(cleanup.error)console.warn('journal_story_cleanup_failed');
  }catch{console.warn('journal_story_cleanup_failed');}
 }
}
