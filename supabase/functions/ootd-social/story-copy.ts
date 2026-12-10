import type {SupabaseClient} from 'npm:@supabase/supabase-js@2.89.0';
import {inspectMedia} from './meta-publisher.ts';

const uuid=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(v);
type Job={queue_id:string;draft_revision:number;media_kind:string;source_video_path:string|null;render_attempts:number;render_until:string|null};
type Draft={revision:number;platform:string;content_kind:string;editorial:boolean;media_paths:string[]};
type Receipt={draft_revision:number;platform:string;state:string};
export function storyCopyPlan(job:Job,draft:Draft,receipt:Receipt,now:number){
 if(!uuid(job.queue_id)||!Number.isInteger(job.render_attempts)||job.render_attempts<0||job.render_attempts>=5||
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
// Only invoked after the existing publication ticket has recorded a confirmed post.
// Reuses immutable, already validated renditions; never renders a new image or sends a post.
// Keep the existing DB lease/finish protocol and legacy GitHub worker for recovery.
export async function copyPublishedStory(db:SupabaseClient,queueId:string):Promise<boolean>{
 if(!uuid(queueId))return false;
 try{
  const [job,draft,receipt]=await Promise.all([
   db.from('ootd_story_jobs').select('queue_id,draft_revision,media_kind,source_video_path,render_attempts,render_until').eq('queue_id',queueId).eq('state','rendering').maybeSingle(),
   db.from('ootd_social_queue').select('revision,platform,content_kind,editorial,media_paths').eq('id',queueId).maybeSingle(),
   db.from('ootd_social_publications').select('draft_revision,platform,state').eq('queue_id',queueId).eq('state','published').maybeSingle()
  ]);
  if(job.error||draft.error||receipt.error||!job.data||!draft.data||!receipt.data)return false;
  const now=Date.now(),plan=storyCopyPlan(job.data,draft.data,receipt.data,now);
  if(!plan)return false;
  const source=db.storage.from(plan.bucket);
  const signed=await source.createSignedUrl(plan.path,120);
  if(signed.error||!signed.data?.signedUrl)return false;
  const meta=await inspectMedia(signed.data.signedUrl);
  if(meta.mime!==plan.mime||!Number.isSafeInteger(meta.size)||meta.size<12||meta.size>plan.limit)return false;
  // CAS against the same revision and attempt count. A concurrent legacy claimant
  // changes these fields, so only one worker owns the next lease.
  const lease=crypto.randomUUID(),stamp=new Date().toISOString();
  let claim=db.from('ootd_story_jobs').update({render_lease:lease,render_until:new Date(Date.now()+600000).toISOString(),render_attempts:job.data.render_attempts+1,updated_at:stamp})
   .eq('queue_id',queueId).eq('state','rendering').eq('draft_revision',job.data.draft_revision).eq('render_attempts',job.data.render_attempts)
   .eq('media_kind',job.data.media_kind).or('render_until.is.null,render_until.lt.'+stamp);
  claim=job.data.source_video_path===null?claim.is('source_video_path',null):claim.eq('source_video_path',job.data.source_video_path);
  const acquired=await claim.select('queue_id').maybeSingle();
  if(acquired.error||!acquired.data)return false;
  const allowed=await db.rpc('ootd_story_render_allowed',{target:queueId,claim:lease});
  if(allowed.error||allowed.data!==true)return false;
  const destination=queueId+'/'+lease+plan.extension;
  const copied=await source.copy(plan.path,destination,{destinationBucket:'ootd-story-media'});
  if(copied.error)return false;
  // The final receipt rechecks source and lease. Never remove a copied asset on
  // ambiguous receipt failure; the existing cleanup process owns stale assets.
  const finished=await db.rpc('ootd_story_render_finish',{target:queueId,claim:lease});
  return !finished.error&&finished.data===true;
 }catch{return false;}
}
