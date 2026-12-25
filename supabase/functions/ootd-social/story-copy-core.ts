export const storyUuid=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(v);
export type Job={queue_id:string;draft_revision:number;media_kind:string;source_video_path:string|null;render_attempts:number;render_until:string|null};
export type Draft={revision:number;platform:string;content_kind:string;editorial:boolean;media_paths:string[]};
export type Receipt={draft_revision:number;platform:string;state:string};
export function storyCopyPlan(job:Job,draft:Draft,receipt:Receipt,now:number){
 if(!storyUuid(job.queue_id)||!Number.isInteger(job.render_attempts)||job.render_attempts<0||job.render_attempts>=5||
    (job.render_until!==null&&(!Number.isFinite(Date.parse(job.render_until))||Date.parse(job.render_until)>=now))||
    receipt.state!=='published'||receipt.draft_revision!==job.draft_revision||draft.revision!==job.draft_revision||
    receipt.platform!==draft.platform||!Array.isArray(draft.media_paths)||draft.media_paths.length!==1)return null;
 if(job.media_kind==='video'&&!draft.editorial&&draft.content_kind==='reels'&&['facebook_reels','instagram_reels'].includes(draft.platform)){
  if(typeof job.source_video_path!=='string'||!/^[a-f0-9-]{36}\/[a-f0-9-]{36}\.mp4$/.test(job.source_video_path))return null;
  return {bucket:'ootd-social-media',path:job.source_video_path,mime:'video/mp4',extension:'.mp4',limit:12*1024*1024};
 }
 if(job.media_kind==='photo'&&draft.editorial&&draft.content_kind==='photo'&&['facebook_feed','instagram_feed'].includes(draft.platform)){
  const path=draft.media_paths[0];
  if(typeof path!=='string'||!(path===job.queue_id+'.jpg'||(path.startsWith(job.queue_id+'/')&&/^[a-f0-9-]{36}\/[a-f0-9-]{36}\.jpg$/.test(path))))return null;
  return {bucket:'ootd-instagram-editorial',path,mime:'image/jpeg',extension:'.jpg',limit:2*1024*1024};
 }
 return null;
}

export type StoryCopyIO={
 read:(id:string)=>Promise<{job:Job;draft:Draft;receipt:Receipt}|null>;
 probe:(bucket:string,path:string)=>Promise<{mime:string;size:number}|null>;
 claim:(job:Job,lease:string,stamp:string)=>Promise<boolean>;
 allowed:(id:string,lease:string)=>Promise<boolean>;
 copy:(bucket:string,path:string,destination:string)=>Promise<boolean>;
 finish:(id:string,lease:string)=>Promise<boolean>;
};
// The caller must already have recorded a confirmed publication.
export async function copyStoryWithLease(io:StoryCopyIO,queueId:string,clock=Date.now,newLease=()=>crypto.randomUUID()):Promise<boolean>{
 if(!storyUuid(queueId))return false;
 try{
  const rows=await io.read(queueId);
  if(!rows||rows.job.queue_id!==queueId)return false;
  const plan=storyCopyPlan(rows.job,rows.draft,rows.receipt,clock());
  if(!plan)return false;
  const meta=await io.probe(plan.bucket,plan.path);
  if(!meta||meta.mime!==plan.mime||!Number.isSafeInteger(meta.size)||meta.size<12||meta.size>plan.limit)return false;
  const lease=newLease();
  if(!storyUuid(lease)||!await io.claim(rows.job,lease,new Date(clock()).toISOString()))return false;
  if(!await io.allowed(queueId,lease))return false;
  if(!await io.copy(plan.bucket,plan.path,queueId+'/'+lease+plan.extension))return false;
  // Never remove copied assets on ambiguous receipt failure.
  return await io.finish(queueId,lease);
 }catch{return false;}
}
