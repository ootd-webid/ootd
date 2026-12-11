// Threads API is separate from Facebook/Instagram credentials. Never log request URLs.
export const THREADS_APP='1621940742573195';
export const THREADS_USER='ootd.web.id';
export type ThreadsTransport={get:(path:string,params:Record<string,string>)=>Promise<any>;post:(path:string,params:Record<string,string>)=>Promise<any>;wait:(ms:number)=>Promise<void>};
export function validId(v:unknown):v is string{return typeof v==='string'&&/^[0-9]{1,100}$/.test(v);}
function id(v:unknown){if(!validId(v))throw Error('invalid_threads_id');return v;}
export function threadsText(body:string,link:string){
 const text=body.replace(/#[\p{L}\p{N}_]+/gu,'').replace(/\b(?:afiliasi|affiliate)\b/giu,'').trim();
 if(!text||/https?:\/\/|www\./i.test(text)||!/^https:\/\/\S+$/i.test(link))throw Error('invalid_threads_caption');
 const full=text+'\n\n#afiliasi\n'+link;
 if(threadsPublicText(full).length>500)throw Error('threads_caption_too_long');
 return full;
}
export function threadsPublicText(text:string){
 const commercial=/#afiliasi(?![\p{L}\p{N}_])/iu.test(text.replace(/https?:\/\/\S+/gi,''));
 const body=text.replace(/https?:\/\/\S+|#[\p{L}\p{N}_]+|\b(?:afiliasi|affiliate)\b/giu,part=>/^https?:/i.test(part)?part:/afiliasi|affiliate/i.test(part)?'':part).replace(/[ \t]+$/gm,'').replace(/\n{3,}/g,'\n\n').trim();
 if(!commercial)return body;
 const linkStart=body.search(/\nhttps:\/\/\S+$/i);
 const disclosure='Tautan ini bisa memberi kami komisi.';
 if(linkStart<0)return body+'\n\n'+disclosure;
 return body.slice(0,linkStart).trimEnd()+'\n\n'+disclosure+body.slice(linkStart);
}
function knownContainerStatus(value:unknown){return ['FINISHED','IN_PROGRESS','PUBLISHED','EXPIRED','ERROR'].includes(String(value))?String(value):'UNKNOWN';}
export type ThreadsVideoCheckpoint={container?:string;save:(container:string)=>Promise<void>};
export function threadsRetryReason(code:string){return ['media_probe_network','media_unavailable','social_rendition_pending','media_lookup_failed','catalog_lookup_failed'].includes(code)?'threads_network_error':code;}
export function threadsContainerRetryable(code:string){code=threadsRetryReason(code);return code==='threads_container_processing'||code==='threads_network_error'||code==='threads_response_invalid'||code==='threads_http_429'||/^threads_http_5[0-9]{2}$/.test(code);}
export async function prepareThreads(t:ThreadsTransport,account:string,text:string,topic:string,kind:string,media:{url:string;type:'photo'|'video'}[],checkpoint?:ThreadsVideoCheckpoint){
 const root=id(account)+'/threads';
 const ready=async(container:string,video=false)=>{
  // Bound each Edge invocation; a saved video container is polled again by the scheduler.
  const attempts=video?12:8,deadline=Date.now()+(video?48000:24000),delay=video?4000:3000;
  for(let i=0;i<attempts;i++){
   if(i>0&&Date.now()>=deadline)break;
   const r=await t.get(container,{fields:'status,error_message'});
   if(r.status==='FINISHED'){
    // FINISHED can precede availability at the publish endpoint for any media type.
    // Recheck the same container before the first public request.
    await t.wait(video?10000:5000);
    const confirmed=await t.get(container,{fields:'status,error_message'});
    if(confirmed.status==='FINISHED')return;
    if(confirmed.status!=='IN_PROGRESS'){
     console.warn(JSON.stringify({event:'threads_video_container_rejected',state:knownContainerStatus(confirmed.status),...threadsErrorDiagnostic(200,{error:{message:confirmed.error_message}})}));
     throw Error('threads_container_rejected');
    }
    throw Error('threads_container_processing');
   }
   // PUBLISHED, EXPIRED, ERROR and unknown states must never be replayed.
   if(r.status!=='IN_PROGRESS'){
    if(video)console.warn(JSON.stringify({event:'threads_video_container_rejected',state:knownContainerStatus(r.status),...threadsErrorDiagnostic(200,{error:{message:r.error_message}})}));
    throw Error('threads_container_rejected');
   }
   if(i+1<attempts&&Date.now()+delay<deadline)await t.wait(delay);else break;
  }
  throw Error('threads_container_processing');
 };
 const fields={text:threadsPublicText(text),topic_tag:topic};let container:string;
 if(kind==='text'&&media.length===0)container=id((await t.post(root,{...fields,media_type:'TEXT'})).id);
 else if(kind==='photo'&&media.length===1&&media[0].type==='photo')container=id((await t.post(root,{...fields,media_type:'IMAGE',image_url:media[0].url})).id);
 else if(kind==='reels'&&media.length===1&&media[0].type==='video'){
  if(checkpoint?.container)container=id(checkpoint.container);
  else{
   container=id((await t.post(root,{...fields,media_type:'VIDEO',video_url:media[0].url})).id);
   // Save before any poll or public send. Never recreate a known container.
   if(checkpoint)await checkpoint.save(container);
  }
 }
 else if(kind==='multi'&&media.length>=2&&media.length<=10&&media.every(m=>m.type==='photo')){
  const children:string[]=[];for(const m of media)children.push(id((await t.post(root,{media_type:'IMAGE',image_url:m.url,is_carousel_item:'true'})).id));
  for(const child of children)await ready(child);
  container=id((await t.post(root,{...fields,media_type:'CAROUSEL',children:children.join(',')})).id);
 }else throw Error('invalid_threads_media');
 await ready(container,kind==='reels');
 return async()=>id((await t.post(id(account)+'/threads_publish',{creation_id:container})).id);
}

/** Only used after a successful debug_token call authenticated with the app access token
 * obtained using the configured Threads App ID and secret. Threads metadata may omit
 * Facebook-specific app_id/is_valid. Explicit negative/mismatched values fail closed.
 */
export function validateThreadsMetadata(value:unknown,now=Date.now()){
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('threads_debug_missing');
 const d=value as Record<string,unknown>;
 if(d.error!=null||('is_valid' in d&&d.is_valid!==true))throw Error('threads_token_invalid');
 if('app_id' in d&&String(d.app_id)!==THREADS_APP&&String(d.app_id)!=='1142690281880683')throw Error('threads_app_mismatch');
 if(!Array.isArray(d.scopes)||!d.scopes.includes('threads_basic'))throw Error('threads_basic_missing');
 if(!d.scopes.includes('threads_content_publish'))throw Error('threads_publish_scope_missing');
 if(!validId(d.user_id))throw Error('threads_debug_user_missing');
 const expires=d.expires_at;
 if(typeof expires!=='number'||!Number.isSafeInteger(expires)||expires*1000<=now||expires*1000>8640000000000000)throw Error('threads_expiry_invalid');
 return {accountId:d.user_id,expiresAt:new Date(expires*1000).toISOString()};
}

// Do not persist raw Meta error text, request URLs, headers, tokens, or response bodies.
// Classify known phrases into safe diagnostic messages; numeric codes and trace IDs remain useful to Meta support.
export function threadsErrorDiagnostic(status:number,payload:unknown){
 const obj=payload&&typeof payload==='object'&&!Array.isArray(payload)?payload as Record<string,unknown>:{};
 const e=obj.error&&typeof obj.error==='object'&&!Array.isArray(obj.error)?obj.error as Record<string,unknown>:{};
 const numeric=(x:unknown)=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=0&&x<=2147483647?x:null;
 const message=typeof e.message==='string'?e.message.slice(0,4096):'';
 const category=(status===400&&numeric(e.code)===24&&numeric(e.error_subcode)===4279009)?'media_not_found':/already (?:been )?publish/i.test(message)?'already_published':
 /not ready|in.progress|still processing/i.test(message)?'container_processing':
 /expired|expiration/i.test(message)?'expired':
 /rate limit|too many|quota/i.test(message)?'rate_limit':
 /permission|not authorized|access denied/i.test(message)?'permission':
 /aspect ratio|codec|format|duration|resolution|bitrate|video (?:file|size)|unsupported media/i.test(message)?'media_validation':
 /invalid (?:parameter|argument)|creation.id|container.id/i.test(message)?'invalid_parameter':
 /temporar|try again|unknown error|internal error|unexpected error/i.test(message)?'temporary_or_internal':'unclassified';
 return {http_status:status,meta_code:numeric(e.code),meta_subcode:numeric(e.error_subcode),transient:typeof e.is_transient==='boolean'?e.is_transient:null,trace_id:typeof e.fbtrace_id==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(e.fbtrace_id)?e.fbtrace_id:null,category};
}
