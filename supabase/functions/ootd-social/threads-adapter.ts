// Threads API is separate from Facebook/Instagram credentials. Never log request URLs.
export const THREADS_APP='1621940742573195';
export const THREADS_USER='ootd.web.id';
export type ThreadsTransport={get:(path:string,params:Record<string,string>)=>Promise<any>;post:(path:string,params:Record<string,string>)=>Promise<any>;wait:(ms:number)=>Promise<void>};
export function validId(v:unknown):v is string{return typeof v==='string'&&/^[0-9]{1,100}$/.test(v);}
function id(v:unknown){if(!validId(v))throw Error('invalid_threads_id');return v;}
export function threadsText(body:string,link:string){
 const text=body.replace(/#[\p{L}\p{N}_]+/gu,'').trim();
 if(!text||/https?:\/\/|www\./i.test(text)||!/^https:\/\/\S+$/i.test(link))throw Error('invalid_threads_caption');
 const full=text+'\n\n#afiliasi\n'+link;
 if(full.length>500)throw Error('threads_caption_too_long');
 return full;
}
export async function prepareThreads(t:ThreadsTransport,account:string,text:string,topic:string,kind:string,media:{url:string;type:'photo'|'video'}[]){
 const root=id(account)+'/threads';
 const ready=async(container:string)=>{
  for(let i=0;i<8;i++){const r=await t.get(container,{fields:'status,error_message'});if(r.status==='FINISHED')return;if(r.status!=='IN_PROGRESS')throw Error('threads_container_rejected');if(i<7)await t.wait(3000);}
  throw Error('threads_container_processing');
 };
 const fields={text,topic_tag:topic};let container:string;
 if(kind==='text'&&media.length===0)container=id((await t.post(root,{...fields,media_type:'TEXT'})).id);
 else if(kind==='photo'&&media.length===1&&media[0].type==='photo')container=id((await t.post(root,{...fields,media_type:'IMAGE',image_url:media[0].url})).id);
 else if(kind==='reels'&&media.length===1&&media[0].type==='video')container=id((await t.post(root,{...fields,media_type:'VIDEO',video_url:media[0].url})).id);
 else if(kind==='multi'&&media.length>=2&&media.length<=10&&media.every(m=>m.type==='photo')){
  const children:string[]=[];for(const m of media)children.push(id((await t.post(root,{media_type:'IMAGE',image_url:m.url,is_carousel_item:'true'})).id));
  for(const child of children)await ready(child);
  container=id((await t.post(root,{...fields,media_type:'CAROUSEL',children:children.join(',')})).id);
 }else throw Error('invalid_threads_media');
 await ready(container);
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
