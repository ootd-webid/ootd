import type {SupabaseClient} from 'npm:@supabase/supabase-js@2.89.0';
import {inspectMedia} from './meta-publisher.ts';
import {copyStoryWithLease,type StoryCopyIO} from './story-copy-core.ts';

// Invoked only after an existing publication ticket records a confirmed post.
// Reuses immutable media; the legacy GitHub worker can recover expired leases.
export async function copyPublishedStory(db:SupabaseClient,queueId:string):Promise<boolean>{
 const io:StoryCopyIO={
  async read(id){
   const [job,draft,receipt]=await Promise.all([
    db.from('ootd_story_jobs').select('queue_id,draft_revision,media_kind,source_video_path,render_attempts,render_until').eq('queue_id',id).eq('state','rendering').maybeSingle(),
    db.from('ootd_social_queue').select('revision,platform,content_kind,editorial,media_paths').eq('id',id).maybeSingle(),
    db.from('ootd_social_publications').select('draft_revision,platform,state').eq('queue_id',id).eq('state','published').maybeSingle()
   ]);
   if(job.error||draft.error||receipt.error||!job.data||!draft.data||!receipt.data)return null;
   return {job:job.data,draft:draft.data,receipt:receipt.data};
  },
  async probe(bucket,path){
   const signed=await db.storage.from(bucket).createSignedUrl(path,120);
   return signed.error||!signed.data?.signedUrl?null:await inspectMedia(signed.data.signedUrl);
  },
  async claim(job,lease,stamp){
   let claim=db.from('ootd_story_jobs').update({render_lease:lease,render_until:new Date(Date.parse(stamp)+600000).toISOString(),render_attempts:job.render_attempts+1,updated_at:stamp})
    .eq('queue_id',job.queue_id).eq('state','rendering').eq('draft_revision',job.draft_revision).eq('render_attempts',job.render_attempts)
    .eq('media_kind',job.media_kind).or('render_until.is.null,render_until.lt.'+stamp);
   claim=job.source_video_path===null?claim.is('source_video_path',null):claim.eq('source_video_path',job.source_video_path);
   const acquired=await claim.select('queue_id').maybeSingle();
   return !acquired.error&&!!acquired.data;
  },
  async allowed(id,lease){
   const result=await db.rpc('ootd_story_render_allowed',{target:id,claim:lease});
   return !result.error&&result.data===true;
  },
  async copy(bucket,path,destination){
   const result=await db.storage.from(bucket).copy(path,destination,{destinationBucket:'ootd-story-media'});
   return !result.error;
  },
  async finish(id,lease){
   const result=await db.rpc('ootd_story_render_finish',{target:id,claim:lease});
   return !result.error&&result.data===true;
  }
 };
 return copyStoryWithLease(io,queueId);
}
