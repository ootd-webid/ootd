import {createClient} from 'npm:@supabase/supabase-js@2.89.0';
import {createRemoteJWKSet,jwtVerify} from 'npm:jose@6.1.3';
import {trustedWorkflow} from './identity.ts';
import {journalAudio} from './journal-audio.ts';
import {safeStoryCleanup,confirmedStoryCleanup,supersededStoryCleanup,type ConfirmedStoryReference} from './story-retention.ts';

const env=(name:string)=>Deno.env.get(name)||'';
const named=(name:string)=>{try{return JSON.parse(env(name)).default||'';}catch{return '';}};
const db=createClient(env('SUPABASE_URL'),named('SUPABASE_SECRET_KEYS')||env('SUPABASE_SECRET_KEY')||env('SUPABASE_SERVICE_ROLE_KEY'),{auth:{persistSession:false,autoRefreshToken:false}});
const issuer='https://token.actions.githubusercontent.com';
const audience='ootd-social-media-renditions-v1';
const keys=createRemoteJWKSet(new URL(issuer+'/.well-known/jwks'),{timeoutDuration:5000});
const uuid=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v);
const reply=(status:number,data:unknown)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
const maxBytes=12*1024*1024;

Deno.serve(async req=>{
 if(req.method!=='POST'||req.headers.has('origin'))return reply(405,{error:'method'});
 const token=req.headers.get('authorization')?.match(/^Bearer ([A-Za-z0-9_.-]+)$/)?.[1];
 if(!token||token.length>8192)return reply(401,{error:'auth'});
 try{
  const {payload}=await jwtVerify(token,keys,{issuer,audience,algorithms:['RS256'],requiredClaims:['exp','iat','nbf'],maxTokenAge:'10m',clockTolerance:10});
  if(!trustedWorkflow(payload))return reply(403,{error:'workflow'});
 }catch{return reply(401,{error:'auth'});}
 try{
  const action=req.headers.get('x-ootd-media-action');
  if(action==='recovery-needed'){
   const result=await db.rpc('ootd_media_recovery_needed');
   return reply(200,{needed:!!result.error||result.data!==false});
  }
  if(action?.startsWith('journal-'))return await journalAudio(req,db,action);
  if(action==='refresh-editorial-claim'){
   const r=await db.rpc('ootd_refresh_media_claim',{kind_value:'editorial'});
   if(r.error)return reply(503,{error:'refresh_claim_failed'});
   return reply(200,{job:r.data??null});
  }
  if(action==='refresh-editorial-fail'||action==='refresh-editorial-finish'||action==='refresh-editorial-upload'){
   const id=req.headers.get('x-ootd-media-job'),lease=req.headers.get('x-ootd-media-lease');
   if(!uuid(id)||!uuid(lease))return reply(400,{error:'job'});
   const allowed=await db.rpc('ootd_refresh_media_allowed',{target_job:id,claim:lease,kind_value:'editorial'});
   if(allowed.error||allowed.data!==true)return reply(409,{error:'lease'});
   if(action!=='refresh-editorial-upload'){
    const r=await db.rpc('ootd_refresh_media_finish',{target_job:id,claim:lease,...(action==='refresh-editorial-fail'?{code:'render_failed'}:{})});
    return reply(r.error||r.data!==true?409:200,{recorded:r.data===true});
   }
   const role=req.headers.get('x-ootd-refresh-asset');
   if(role!=='story'&&role!=='editorial')return reply(400,{error:'asset'});
   const job=await db.from('ootd_draft_refresh_jobs').select('target').eq('id',id).eq('media_lease',lease).eq('state','candidate').maybeSingle();
   if(job.error||!uuid(job.data?.target))return reply(409,{error:'job'});
   if(role==='editorial'){
    const q=await db.from('ootd_social_queue').select('content_kind').eq('id',job.data.target).maybeSingle();
    if(q.error||q.data?.content_kind!=='photo')return reply(409,{error:'kind'});
   }
   const size=Number(req.headers.get('content-length'));
   if(req.headers.get('content-type')!=='image/jpeg'||!Number.isInteger(size)||size<12||size>2*1024*1024||!req.body)return reply(400,{error:'media_limit'});
   const reader=req.body.getReader(),bytes=new Uint8Array(size);let offset=0;
   try{for(;;){const p=await reader.read();if(p.done)break;if(offset+p.value.length>size){await reader.cancel();return reply(400,{error:'length'});}bytes.set(p.value,offset);offset+=p.value.length;}}finally{reader.releaseLock();}
   if(offset!==size||bytes[0]!==255||bytes[1]!==216||bytes[size-2]!==255||bytes[size-1]!==217)return reply(400,{error:'media_signature'});
   const saved=await db.storage.from(role==='story'?'ootd-story-media':'ootd-instagram-editorial').upload(job.data.target+'/'+lease+'.jpg',bytes,{contentType:'image/jpeg',upsert:false,cacheControl:'3600'});
   return saved.error?reply(503,{error:'storage_failed'}):reply(200,{recorded:true});
  }
  if(action==='story-cleanup'){
   const r=await db.rpc('ootd_story_cleanup_paths');
   if(r.error||!Array.isArray(r.data)||r.data.length>100||r.data.some((p:unknown)=>typeof p!=='string'||!/^[a-f0-9-]{36}\/[a-f0-9-]{36}\.(jpg|mp4)$/.test(p)))return reply(503,{error:'story_cleanup_failed'});
   // A separate service-only selector allows shorter retention solely for confirmed Stories.
   const early=await db.rpc('ootd_story_cleanup_confirmed_paths');
   if(early.error||!Array.isArray(early.data)||early.data.length>50||early.data.some((p:unknown)=>typeof p!=='string'||!/^[a-f0-9-]{36}\/[a-f0-9-]{36}\.(jpg|mp4)$/.test(p)))return reply(503,{error:'story_cleanup_failed'});
   const superseded=await db.rpc('ootd_story_cleanup_superseded_paths');
   if(superseded.error||!Array.isArray(superseded.data)||superseded.data.length>50||superseded.data.some((p:unknown)=>typeof p!=='string'||!/^[a-f0-9-]{36}\/[a-f0-9-]{36}\.(jpg|mp4)$/.test(p)))return reply(503,{error:'story_cleanup_failed'});
   if(!r.data.length&&!early.data.length&&!superseded.data.length)return reply(200,{removed:0});
   // Recheck job references, including uncertain and failed receipts, before storage deletion.
   // Batches keep URL size bounded; any incomplete lookup stops cleanup entirely.
   const supersededPaths:string[]=[...new Set<string>(superseded.data)];
   const oldPaths:string[]=[...new Set<string>(r.data)].filter(p=>!supersededPaths.includes(p));
   const earlyPaths:string[]=[...new Set<string>(early.data)].filter(p=>!oldPaths.includes(p)&&!supersededPaths.includes(p)).slice(0,Math.max(0,100-oldPaths.length));
   const orphanPaths=supersededPaths.slice(0,Math.max(0,100-oldPaths.length-earlyPaths.length));
   const paths=[...oldPaths,...earlyPaths,...orphanPaths];
   const jobs:ConfirmedStoryReference[]=[];
   for(let i=0;i<paths.length;i+=20){
    const refs=await db.from('ootd_story_jobs').select('asset_path,queue_id,state,remote_id,published_at,updated_at,render_until').in('asset_path',paths.slice(i,i+20)).limit(1000);
    if(refs.error||!Array.isArray(refs.data)||refs.data.length>=1000)return reply(503,{error:'story_cleanup_failed'});
    jobs.push(...refs.data);
   }
   let orphanEligible:string[]=[];
   if(orphanPaths.length){
    const check=await db.rpc('ootd_story_cleanup_superseded_paths');
    if(check.error||!Array.isArray(check.data)||check.data.length>50||check.data.some((p:unknown)=>typeof p!=='string'||!/^[a-f0-9-]{36}\/[a-f0-9-]{36}\.(jpg|mp4)$/.test(p)))return reply(503,{error:'story_cleanup_failed'});
    orphanEligible=supersededStoryCleanup(orphanPaths,check.data,jobs);
   }
   const eligible=[...safeStoryCleanup(oldPaths,jobs),...confirmedStoryCleanup(earlyPaths,jobs),...orphanEligible];
   if(!eligible.length)return reply(200,{removed:0});
   const verified=await db.rpc('ootd_social_archive_batch',{verified:true});
   if(verified.error||!Array.isArray(verified.data))return reply(503,{error:'archive_recheck'});
   const archived=new Set(verified.data.filter((f:{bucket_id:string})=>f.bucket_id==='ootd-story-media').map((f:{name:string})=>f.name));
   const safe=eligible.filter(path=>archived.has(path));
   if(!safe.length)return reply(200,{removed:0});
   const deleted=await db.storage.from('ootd-story-media').remove(safe);
   return deleted.error?reply(503,{error:'story_cleanup_failed'}):reply(200,{removed:deleted.data?.length??0});
  }
  if(action==='story-claim'){
   const result=await db.rpc('ootd_story_render_claim');if(result.error)return reply(503,{error:'story_claim_failed'});
   const j=result.data;if(!j)return reply(200,{job:null});
   if(j.kind==='text'){
    if(!uuid(j.id)||!uuid(j.lease)||typeof j.caption!=='string'||j.caption.length<60||[...j.caption].length>600||/https?:\/\/|www\.|#/i.test(j.caption))return reply(503,{error:'story_claim_invalid'});
    return reply(200,{job:{id:j.id,lease:j.lease,kind:'text',caption:j.caption}});
   }
   const kind=j.kind==='video'?'video':'photo';
   if(!uuid(j.id)||!uuid(j.lease)||(kind==='video'?!/^[a-f0-9-]{36}\/[a-f0-9-]{36}\.mp4$/.test(j.source):!(j.source===j.id+'.jpg'||(typeof j.source==='string'&&j.source.startsWith(j.id+'/')&&/^[a-f0-9-]{36}\/[a-f0-9-]{36}\.jpg$/.test(j.source)))))return reply(503,{error:'story_claim_invalid'});
   const signed=await db.storage.from(kind==='video'?'ootd-social-media':'ootd-instagram-editorial').createSignedUrl(j.source,900);
   if(signed.error||!signed.data?.signedUrl)return reply(503,{error:'story_source_unavailable'});
   return reply(200,{job:{id:j.id,lease:j.lease,kind,url:signed.data.signedUrl}});
  }
  if(action==='editorial-claim'){
   const result=await db.rpc('ootd_instagram_editorial_render_claim');
   if(result.error)return reply(503,{error:'editorial_claim_failed'});
   return reply(200,{job:result.data??null});
  }
  if(action==='editorial-upload'||action==='story-upload'){
   const story=action==='story-upload';
   const id=req.headers.get('x-ootd-media-job'),lease=req.headers.get('x-ootd-media-lease');
   if(!uuid(id)||!uuid(lease))return reply(400,{error:'job'});
   const valid=await db.rpc(story?'ootd_story_render_allowed':'ootd_instagram_editorial_render_allowed',{target:id,claim:lease});
   if(valid.error||valid.data!==true)return reply(409,{error:'lease'});
   const video=story&&req.headers.get('content-type')==='video/mp4';
   if(video){
    const job=await db.from('ootd_story_jobs').select('media_kind').eq('queue_id',id).eq('render_lease',lease).eq('state','rendering').maybeSingle();
    if(job.error||job.data?.media_kind!=='video')return reply(409,{error:'story_kind_mismatch'});
   }else if(story){
    // Compatible with deployments before the additive media_kind migration.
    const job=await db.from('ootd_story_jobs').select('*').eq('queue_id',id).eq('render_lease',lease).eq('state','rendering').maybeSingle();
    if(job.error||!job.data||job.data.media_kind==='video')return reply(409,{error:'story_kind_mismatch'});
   }
   const mime=video?'video/mp4':'image/jpeg',extension=video?'.mp4':'.jpg';
   const size=Number(req.headers.get('content-length'));
   if(req.headers.get('content-type')!==mime||!Number.isInteger(size)||size<12||size>(video?maxBytes:2*1024*1024)||!req.body)return reply(400,{error:'media_limit'});
   const reader=req.body.getReader(),parts:Uint8Array[]=[];let length=0;
   try{while(true){const p=await reader.read();if(p.done)break;length+=p.value.length;if(length>size){await reader.cancel();return reply(400,{error:'media_limit'});}parts.push(p.value);}}finally{reader.releaseLock();}
   if(length!==size)return reply(400,{error:'length'});
   const bytes=new Uint8Array(length);let offset=0;for(const part of parts){bytes.set(part,offset);offset+=part.length;}
   if(video?new TextDecoder().decode(bytes.subarray(4,8))!=='ftyp':bytes[0]!==255||bytes[1]!==216||bytes[length-2]!==255||bytes[length-1]!==217)return reply(400,{error:'media_signature'});
   const saved=await db.storage.from(story?'ootd-story-media':'ootd-instagram-editorial').upload(story?id+'/'+lease+extension:id+'.jpg',bytes,{contentType:mime,upsert:false,cacheControl:'3600'});
   if(saved.error)return reply(503,{error:'storage_failed'});
   if(story){const done=await db.rpc('ootd_story_render_finish',{target:id,claim:lease});if(done.error||done.data!==true)return reply(409,{error:'story_receipt_not_confirmed'});}
   return reply(200,{recorded:true});
  }
  if(action==='cleanup'){
   const r=await db.rpc('ootd_social_media_cleanup_claim');
   if(r.error||!Array.isArray(r.data)||r.data.length>100||r.data.some((p:unknown)=>typeof p!=='string'||!/^[a-f0-9-]{36}\/[a-f0-9-]{36}\.(mp4|jpg)$/.test(p)))return reply(503,{error:'cleanup_claim_failed'});
   if(!r.data.length)return reply(200,{removed:0});
   const deleted=await db.storage.from('ootd-social-media').remove(r.data);
   if(deleted.error)return reply(503,{error:'cleanup_storage_failed'});
   return reply(200,{removed:deleted.data?.length??0});
  }
  if(action==='threads-video-audit'){
   // Existing main-branch OIDC authorization above also gates short-lived read-only audit URLs.
   const r=await db.from('ootd_threads_queue').select('media_paths').eq('content_kind','reels').eq('state','uncertain').gt('updated_at',new Date(Date.now()-86400000).toISOString()).order('updated_at',{ascending:false}).limit(1).maybeSingle();
   if(r.error)return reply(503,{error:'audit_lookup_failed'});
   const path=r.data?.media_paths?.[0];if(typeof path!=='string'||!/^[a-f0-9-]{36}\/[A-Za-z0-9_.-]{1,180}$/.test(path))return reply(200,{files:[]});
   const files:{profile:string;url:string}[]=[];
   for(const profile of ['reels','threads_video']){
    const resolved=await db.rpc('ootd_social_media_resolve',{bucket:'product-videos',path,kind:profile});
    if(resolved.error)return reply(503,{error:'audit_lookup_failed'});
    if(typeof resolved.data!=='string'||!/^[a-f0-9-]{36}\/[a-f0-9-]{36}\.mp4$/.test(resolved.data))continue;
    const signed=await db.storage.from('ootd-social-media').createSignedUrl(resolved.data,300);
    if(signed.error||!signed.data?.signedUrl)return reply(503,{error:'audit_source_unavailable'});
    files.push({profile,url:signed.data.signedUrl});
   }
   return reply(200,{files});
  }
  if(action==='claim'){
   const r=await db.rpc('ootd_social_media_claim');
   if(r.error)return reply(503,{error:'claim_failed'});
   const j=r.data;
   if(!j)return reply(200,{job:null});
   const signed=await db.storage.from(j.bucket).createSignedUrl(j.path,900);
   if(signed.error||!signed.data?.signedUrl){
    await db.rpc('ootd_social_media_finish',{job:j.id,claim:j.lease,code:'source_unavailable'});
    return reply(503,{error:'source_unavailable'});
   }
   return reply(200,{job:{id:j.id,lease:j.lease,purpose:j.purpose,url:signed.data.signedUrl}});
  }
  const id=req.headers.get('x-ootd-media-job'),lease=req.headers.get('x-ootd-media-lease');
  if(!uuid(id)||!uuid(lease))return reply(400,{error:'job'});
  if(action==='fail'){
   const code=req.headers.get('x-ootd-media-error')||'conversion_failed';
   if(!/^[a-z0-9_]{1,80}$/.test(code))return reply(400,{error:'code'});
   const r=await db.rpc('ootd_social_media_finish',{job:id,claim:lease,code});
   return reply(r.error||r.data!==true?409:200,{recorded:!r.error&&r.data===true});
  }
  if(action!=='upload')return reply(400,{error:'action'});
  const j=await db.from('ootd_social_media_jobs').select('id,purpose').eq('id',id).eq('lease',lease).eq('state','working').gt('lease_until',new Date().toISOString()).maybeSingle();
  if(j.error||!j.data)return reply(409,{error:'lease'});
  const video=['reels','threads_video'].includes(j.data.purpose),mime=video?'video/mp4':'image/jpeg';
  const size=Number(req.headers.get('content-length'));
  if(req.headers.get('content-type')!==mime||!Number.isInteger(size)||size<12||size>maxBytes||!req.body)return reply(400,{error:'media_limit'});
  const reader=req.body.getReader(),parts:Uint8Array[]=[];let length=0;
  try{while(true){const p=await reader.read();if(p.done)break;length+=p.value.length;if(length>size||length>maxBytes){await reader.cancel();return reply(400,{error:'media_limit'});}parts.push(p.value);}}finally{reader.releaseLock();}
  if(length!==size)return reply(400,{error:'length'});
  const bytes=new Uint8Array(length);let offset=0;for(const p of parts){bytes.set(p,offset);offset+=p.length;}
  const valid=video?String.fromCharCode(...bytes.subarray(4,8))==='ftyp':bytes[0]===255&&bytes[1]===216&&bytes[length-2]===255&&bytes[length-1]===217;
  if(!valid)return reply(400,{error:'media_signature'});
  const path=id+'/'+lease+(video?'.mp4':'.jpg');
  const saved=await db.storage.from('ootd-social-media').upload(path,bytes,{contentType:mime,upsert:false,cacheControl:'3600'});
  if(saved.error)return reply(503,{error:'storage_failed'});
  const done=await db.rpc('ootd_social_media_finish',{job:id,claim:lease,output_bytes:length});
  if(done.error||done.data!==true){
   // Do not remove the object on an ambiguous database response: a committed
   // receipt might already reference it. Attempts use unique paths.
   return reply(409,{error:'receipt_not_confirmed'});
  }
  return reply(200,{recorded:true});
 }catch{return reply(503,{error:'worker_failed'});}
});
