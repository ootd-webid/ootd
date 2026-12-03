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
