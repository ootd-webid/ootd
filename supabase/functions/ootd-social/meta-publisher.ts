import {instagramEngagementComment} from './instagram-engagement.ts';
import {productCopy} from './product-copy.ts';
// Meta adapter: separate reversible preparation from the single public send.
export type MetaTransport = {
 get(path:string,params:Record<string,string>):Promise<any>;
 post(path:string,params:Record<string,string>):Promise<any>;
 upload(url:string,fileUrl:string):Promise<void>;
 wait(ms:number):Promise<void>;
};
export type MediaAsset={url:string;type:'photo'|'video'};
export type PublishDraft={meta_copy?:{tags?:string[];comment?:string;revision?:number};queue_id?:string;product_slug?:string|null;editorial?:boolean;platform:string;content_kind:string;caption:string;affiliate_url:string;comment_hashtags:string[]};
export type Prepared={receiptId?:string;send:()=>Promise<{state:'published'|'submitted';id:string}>};
export class PublishProblem extends Error {
 constructor(public code:string,public retryable=false){super(code);}
}
// Diagnostics contain only allowlisted route categories, numeric provider
// codes and a classified error category. Never emit raw URLs, IDs or messages.
export function metaErrorDiagnostic(method:string,path:string,status:number,payload:unknown){
 const route=/^[0-9_]+\/(media|media_publish|video_reels|photos|feed|comments)$/.exec(path)?.[1]??(/^[0-9_]+$/.test(path)?'object_read':'other');
 const e=payload&&typeof payload==='object'&&!Array.isArray(payload)?payload as Record<string,unknown>:{};
 const numeric=(x:unknown)=>typeof x==='number'&&Number.isSafeInteger(x)&&x>0&&x<100000000?x:null;
 const message=typeof e.message==='string'?e.message.slice(0,2048):'';
 const category=/rate limit|too many|quota/i.test(message)?'rate_limit':/permission|not authorized|access denied/i.test(message)?'permission':
  /expired/i.test(message)?'expired':/download|fetch|could not access|not accessible/i.test(message)?'media_fetch':
  /aspect ratio|codec|format|resolution|unsupported media|file size/i.test(message)?'media_validation':
  /not ready|processing/i.test(message)?'processing':/temporar|try again|unknown error|internal error/i.test(message)?'temporary_or_internal':'unclassified';
 return {method:method==='GET'?'GET':method==='POST'?'POST':'other',route,http_status:Number.isInteger(status)&&status>=100&&status<=599?status:null,meta_code:numeric(e.code),meta_subcode:numeric(e.error_subcode),transient:typeof e.is_transient==='boolean'?e.is_transient:null,category};
}
export function publicationFailureOutcome(error:unknown,publicSendStarted:boolean):'uncertain'|'retry'|'failed'{
 return publicSendStarted?'uncertain':error instanceof PublishProblem&&error.retryable?'retry':'failed';
}
// Signed-media HEAD is reversible; never classify transport failures as permanent.
export async function inspectMedia(url:string,fetcher:typeof fetch=fetch):Promise<{mime:string;size:number}>{
 let response:Response;
 try{response=await fetcher(url,{method:'HEAD',signal:AbortSignal.timeout(8000),redirect:'error'});}
 catch{throw new PublishProblem('media_probe_network',true);}
 const mime=(response.headers.get('content-type')??'').split(';')[0].toLowerCase();
 const size=Number(response.headers.get('content-length'));
 if(!response.ok||!Number.isFinite(size)||size<=0)throw new PublishProblem('media_unavailable',true);
 return {mime,size};
}
function id(value:unknown):string{
 if(typeof value!=='string'||!/^[0-9_]{1,100}$/.test(value))throw new PublishProblem('invalid_meta_id');
 return value;
}
function validCount(kind:string,media:MediaAsset[]){
 return kind==='text'?media.length===0:kind==='multi'?media.length>=2&&media.length<=10&&media.every(m=>m.type==='photo'):
 kind==='photo'?media.length===1&&media[0].type==='photo':kind==='reels'?media.length===1&&media[0].type==='video':false;
}
// Keep the stored narrative plain for duplicate checks. Append topical tags only at preview/send.
export function facebookNarrativeHashtags(body:string):string[]{
 const tags:string[]=[];
 const rules: [RegExp,string][]=[
 [/\b(?:peci|songkok|kopiah)\b/i,'#PeciPria'],
 [/\bmukena\b/i,'#Mukena'],
 [/\b(?:hijab sport|jilbab olahraga|bergo sport)\b/i,'#HijabSport'],
 [/\b(?:bludru|velvet)\b/i,'#BahanBludru'],
 [/\bkulot\s+palazzo\b|\bpalazzo\b/i,'#KulotPalazzo'],
 [/\bkulot\b/i,'#Kulot'],
 [/\b(?:pashmina)\b/i,'#PashminaStyle'],
 [/\b(?:hijab|kerudung|jilbab|bergo)\b/i,'#HijabStyle'],
 [/\b(?:lebaran|idulfitri)\b/i,'#OOTDLebaran'],
 [/\b(?:ramadan|ramadhan|puasa)\b/i,'#FashionRamadan'],
 [/\b(?:busana muslim|busana santun|modest fashion|syar.i|gamis|abaya)\b/i,'#ModestFashion'],
 [/\b(?:warna|senada|padu padan|memadukan|kombinasi)\b/i,'#PaduPadan'],
 [/\b(?:bahan|kain|tekstur)\b/i,'#TipsFashion'],
 [/\b(?:sehari.hari|kasual|santai)\b/i,'#OOTDHarian'],
 [/\b(?:aksesori|sepatu|tas)\b/i,'#FashionStyle']
 ];
 for(const [pattern,tag] of rules)if(pattern.test(body))tags.push(tag);
 if(!tags.length)tags.push('#InspirasiFashion');
 tags.push('#OOTD');
 return [...new Set(tags)].slice(0,5);
}
const affiliateTag=/#afiliasi(?![\p{L}\p{N}_])/iu;
// Automated outbound fallback: commercial label, never an editorial sentence.
// A text label does not replace native paid-partnership settings where required.
const affiliateLabel='Iklan';
const commercialTag=(tag:string)=>/afiliasi|affiliate|komisi/i.test(tag);
// Topical comments must not contain redundant ad labels. Do not use this
// filter to remove a required disclosure from the actual outgoing caption.
const nonTopicalTag=(tag:string)=>commercialTag(tag)||/commission|iklan|sponsor|paid_?partnership|paid_?promotion/i.test(tag)||/^#(?:ad|ads|advertisement)$/i.test(tag);
function cleanPromotionText(body:string){return body.replace(/(?:^|\n)\s*(?:Saya dapat menerima komisi\.|Iklan)\s*(?=\n|$)/gi,'').replace(/#[\p{L}\p{N}_]+/gu,tag=>commercialTag(tag)?'':tag).replace(/\b(?:afiliasi|affiliate)\b/giu,'').replace(/[ \t]+$/gm,'').trim();}
export function metaCommentTags(caption:string,commentHashtags:readonly string[]=[]){
 const used=new Set((caption.match(/#[\p{L}\p{N}_]+/gu)??[]).filter(tag=>!commercialTag(tag)).map(tag=>tag.toLowerCase()));
 const unique=new Map(commentHashtags.filter(tag=>typeof tag==='string'&&/^#[\p{L}\p{N}_]{1,50}$/u.test(tag)&&!nonTopicalTag(tag)&&!used.has(tag.toLowerCase())).map(tag=>[tag.toLowerCase(),tag]));
 return [...unique.values()].slice(0,Math.max(0,5-used.size)).join(' ');
}
// Each public side effect has its own durable receipt. Never replay an ambiguous send.
function instagramPhotoCaption(clean:string, extra:readonly string[]){
 const tags=[...(clean.match(/#[\p{L}\p{N}_]{1,50}/gu)??[]),...extra,...facebookNarrativeHashtags(clean)];
 const unique=new Map<string,string>();
 for(const tag of tags){
  if(/^#[\p{L}\p{N}_]{1,50}$/u.test(tag)&&!commercialTag(tag)&&!unique.has(tag.toLowerCase()))unique.set(tag.toLowerCase(),tag);
 }
 const body=clean.replace(/#[\p{L}\p{N}_]+/gu,'').replace(/[ \t]+$/gm,'').trim();
 if(!body)throw new PublishProblem('invalid_caption');
 return body+'\n\n'+[...unique.values()].slice(0,5).join(' ');
}
export function publicationComments(q:PublishDraft):{link:string;hashtags:string}{
 // Keep the existing receipt field for compatibility; it now contains a question.
 const link=q.platform==='facebook_reels'&&/^https:\/\/\S+$/i.test(q.affiliate_url)?'Klik link di bawah 👇\n'+q.affiliate_url:'';
 return {link,hashtags:instagramEngagementComment(q.caption,q.queue_id,q.editorial===true)};
}
export function facebookNarrativeCaption(body:string){return body.trim()+'\n\n'+facebookNarrativeHashtags(body).join(' ');}
export function makeCaption(q:PublishDraft){
 const body=q.caption.trim();
 if(q.editorial===true){
  if(!((q.platform==='facebook_text'&&q.content_kind==='text')||(['instagram_feed','facebook_feed'].includes(q.platform)&&q.content_kind==='photo'))||q.affiliate_url!==''||q.comment_hashtags.length!==0||body.length<60||body.length>600||/https?:\/\/|www\.|#/i.test(body))throw new PublishProblem('invalid_editorial_caption');
  return facebookNarrativeCaption(cleanPromotionText(body));
 }
 if(!body||body.length>2000||/https?:\/\//i.test(body)||!/^https:\/\//i.test(q.affiliate_url))throw new PublishProblem('invalid_caption');
 const reels=q.platform==='instagram_reels'||q.platform==='facebook_reels';
 if(!reels&&!affiliateTag.test(body))throw new PublishProblem('missing_disclosure');
 const clean=cleanPromotionText(body);
 if(!clean)throw new PublishProblem('invalid_caption');
 const bodyText=q.platform.startsWith('instagram_')?instagramPhotoCaption(clean,q.comment_hashtags??[]):clean;
 const content=reels?bodyText:affiliateLabel+'\n\n'+bodyText;
 const result=q.platform.startsWith('instagram_')?content:q.product_slug?productCopy('facebook',bodyText,q.affiliate_url,q.product_slug):content+'\n'+q.affiliate_url;
 if(result.length>(q.platform.startsWith('instagram_')?2200:5000))throw new PublishProblem('caption_too_long');
 return result;
}
async function ready(t:MetaTransport,container:string){
 for(let i=0;i<4;i++){
  const s=await t.get(container,{fields:'status_code,status'});
  if(s.status_code==='FINISHED')return;
  if(s.status_code==='ERROR'||s.status_code==='EXPIRED'){
   // Persist only a recognized numeric code, never raw Meta text or signed URLs.
   const code=String(s.status??'').match(/\b(220[0-9]{4})\b/)?.[1];
   if(code)console.warn('Instagram media processing error:',code);
   throw new PublishProblem(s.status_code==='EXPIRED'?'instagram_container_expired':code?'instagram_media_rejected_'+code:'instagram_media_rejected');
  }
  if(s.status_code!=='IN_PROGRESS')throw new PublishProblem('instagram_container_unknown');
  if(i<3)await t.wait(5000);
 }
 throw new PublishProblem('instagram_processing',true);
}
export type ContainerCheckpoint={container?:string;children?:string[];save:(container:string)=>Promise<void>;saveChildren?:(children:string[])=>Promise<void>};
export async function prepareMeta(t:MetaTransport,page:string,ig:string,q:PublishDraft,media:MediaAsset[],checkpoint?:ContainerCheckpoint):Promise<Prepared>{
 const kind=q.content_kind,instagram=q.platform.startsWith('instagram_');
 // Story publishing needs a separate visual-disclosure check before enabling.
 if(!validCount(kind,media)||!['facebook_feed','facebook_reels','facebook_text','instagram_feed','instagram_reels'].includes(q.platform))
  throw new PublishProblem('unsupported_content_or_media');
 if((kind==='reels')!==q.platform.endsWith('_reels')||(kind==='text')!==(q.platform==='facebook_text'))
  throw new PublishProblem('platform_kind_mismatch');
 const original=makeCaption(q);
 const tags=Array.isArray(q.meta_copy?.tags)?q.meta_copy.tags.filter(x=>typeof x==='string'&&/^#[\p{L}\p{N}_]{2,45}$/u.test(x)&&!nonTopicalTag(x)).slice(0,q.platform.startsWith('instagram')?5:3):[];
 const revised=original.replace(/(^|\s)#[\p{L}\p{N}_]+/gu,'$1').trimEnd()+'\n\n'+tags.join(' ');
 const caption=tags.length&&revised.length<=(q.platform.startsWith('instagram')?2200:5000)?revised:original;
 if(instagram){
  let container:string;
  if(checkpoint?.container)container=id(checkpoint.container);
  else{
   if(kind==='multi'){
    const children=(checkpoint?.children??[]).map(id);
    if(children.length>media.length||new Set(children).size!==children.length)throw new PublishProblem('invalid_carousel_checkpoint');
    if(checkpoint&&!checkpoint.saveChildren)throw new PublishProblem('carousel_checkpoint_unavailable');
    for(const asset of media.slice(children.length)){
     children.push(id((await t.post(ig+'/media',{image_url:asset.url,is_carousel_item:'true'})).id));
     if(checkpoint?.saveChildren)await checkpoint.saveChildren([...children]);
    }
    for(const child of children)await ready(t,child);
    container=id((await t.post(ig+'/media',{media_type:'CAROUSEL',children:children.join(','),caption})).id);
   }else if(kind==='reels'){
    container=id((await t.post(ig+'/media',{media_type:'REELS',video_url:media[0].url,caption,share_to_feed:'false'})).id);
   }else{
    container=id((await t.post(ig+'/media',{image_url:media[0].url,caption})).id);
   }
   if(checkpoint)await checkpoint.save(container);
  }
  await ready(t,container);
  return {send:async()=>({state:'published',id:id((await t.post(ig+'/media_publish',{creation_id:container})).id)})};
 }
 if(kind==='reels'){
  const started=await t.post(page+'/video_reels',{upload_phase:'start'});
  const video=id(started.video_id);
  if(typeof started.upload_url!=='string')throw new PublishProblem('invalid_upload_url');
  await t.upload(started.upload_url,media[0].url);
  return {receiptId:video,send:async()=>{
   const result=await t.post(page+'/video_reels',{upload_phase:'finish',video_id:video,video_state:'PUBLISHED',description:caption});
   if(result.success!==true)throw new PublishProblem('facebook_finish_unconfirmed');
   // Finish acknowledges submission, not necessarily that a Reel is public.
   return {state:'submitted',id:video};
  }};
 }
 if(kind==='text'){
  return {send:async()=>({state:'published',id:id((await t.post(page+'/feed',{message:caption})).id)})};
 }
 if(kind==='photo'){
  return {send:async()=>({state:'published',id:id((await t.post(page+'/photos',{url:media[0].url,caption,published:'true'})).post_id)})};
 }
 const attached:{media_fbid:string}[]=[];
 for(const m of media){
  const photo=await t.post(page+'/photos',{url:m.url,published:'false'});
  attached.push({media_fbid:id(photo.id)});
 }
 return {send:async()=>({state:'published',id:id((await t.post(page+'/feed',{message:caption,attached_media:JSON.stringify(attached)})).id)})};
}
export function facebookReelState(result:any):'published'|'submitted'|'failed'{
 const s=result?.status;
 if(s?.publishing_phase?.status==='complete'&&s?.publishing_phase?.publish_status==='published')return 'published';
 if([s?.uploading_phase,s?.processing_phase,s?.publishing_phase].some(p=>p?.status==='error')||s?.video_status==='error')return 'failed';
 return 'submitted';
}
