import {PublishProblem,type MetaTransport} from './meta-publisher.ts';
const id=(v:unknown):v is string=>typeof v==='string'&&/^[0-9]{1,100}$/.test(v);
export type StoryCheckpoint={container?:string;save:(container:string)=>Promise<void>};
export async function prepareInstagramStory(t:MetaTransport,ig:string,imageUrl:string,kind:'photo'|'video'='photo',checkpoint?:StoryCheckpoint){
 if(!id(ig)||!/^https:\/\//.test(imageUrl))throw new PublishProblem('story_input_invalid');
 const container=checkpoint?.container??(await t.post(ig+'/media',{media_type:'STORIES',[kind==='video'?'video_url':'image_url']:imageUrl})).id;
 if(!id(container))throw new PublishProblem('story_container_invalid');
 if(checkpoint&&!checkpoint.container)await checkpoint.save(container);
 const attempts=kind==='video'?8:4;
 for(let i=0;i<attempts;i++){
  const r=await t.get(container,{fields:'status_code'});
  if(r.status_code==='FINISHED')return async()=>{const sent=(await t.post(ig+'/media_publish',{creation_id:container})).id;if(!id(sent))throw new PublishProblem('story_send_unconfirmed');return sent;};
  if(r.status_code!=='IN_PROGRESS')throw new PublishProblem('story_container_rejected');
  if(i+1<attempts)await t.wait(5000);
 }
 throw new PublishProblem('story_container_processing',true);
}


const fbId=(v:unknown):string=>{
 const s=typeof v==='number'&&Number.isSafeInteger(v)?String(v):v;
 if(typeof s!=='string'||! /^[0-9_]{1,100}$/.test(s))throw new PublishProblem('story_receipt_invalid');
 return s;
};
export async function prepareFacebookStory(t:MetaTransport,page:string,mediaUrl:string,kind:'photo'|'video',checkpoint:StoryCheckpoint){
 if(!id(page)||!/^https:\/\//.test(mediaUrl))throw new PublishProblem('story_input_invalid');
 let container=checkpoint.container;
 if(!container){
  if(kind==='photo'){
   container=fbId((await t.post(page+'/photos',{published:'false',url:mediaUrl})).id);
   await checkpoint.save(container);
  }else{
   const started=await t.post(page+'/video_stories',{upload_phase:'start'});
   container=fbId(started.video_id);
   if(typeof started.upload_url!=='string')throw new PublishProblem('story_upload_invalid');
   // Save after acknowledged upload; an abandoned unpublished upload is not a public side effect.
   await t.upload(started.upload_url,mediaUrl);
   await checkpoint.save(container);
  }
 }
 const media=fbId(container);
 if(kind==='video'){
  let ready=false;
  for(let i=0;i<4;i++){
   const row=await t.get(media,{fields:'status'});
   if(row.status?.video_status==='error'||row.status?.uploading_phase?.status==='error')throw new PublishProblem('story_container_rejected');
   if(row.status?.uploading_phase?.status==='complete'){ready=true;break;}
   if(i<3)await t.wait(3000);
  }
  if(!ready)throw new PublishProblem('story_container_processing',true);
 }
 return async()=>{
  const result=await t.post(page+(kind==='photo'?'/photo_stories':'/video_stories'),kind==='photo'?{photo_id:media}:{upload_phase:'finish',video_id:media});
  if(result.success!==true)throw new PublishProblem('story_send_unconfirmed');
  return fbId(result.post_id);
 };
}
export function facebookStoryReceiptMatches(result:unknown,postId:string){
 if(!/^[0-9_]{1,100}$/.test(postId)||!result||typeof result!=='object')return false;
 const rows=(result as {data?:unknown}).data;
 return Array.isArray(rows)&&rows.some(row=>row&&typeof row==='object'&&typeof row.post_id==='string'&&row.post_id===postId&&typeof row.status==='string'&&row.status.toUpperCase()==='PUBLISHED');
}
export async function confirmFacebookStory(t:MetaTransport,page:string,postId:string){
 // Match the exact provider post ID. A missing/unknown receipt is not proof of failure.
 for(let i=0;i<3;i++){
  try{
   const result=await t.get(page+'/stories',{fields:'post_id,status',limit:'25'});
   if(facebookStoryReceiptMatches(result,postId))return true;
  }catch{/* No public retry after a send. */}
  if(i<2)await t.wait(2000);
 }
 return false;
}
