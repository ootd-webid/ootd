import test from 'node:test';
import assert from 'node:assert/strict';
import {storyCopyPlan,copyStoryWithLease,type StoryCopyIO} from '../supabase/functions/ootd-social/story-copy-core';

const id='00000000-0000-4000-8000-000000000001';
const sourceId='00000000-0000-4000-8000-000000000002';
const version='00000000-0000-4000-8000-000000000003';
const job={queue_id:id,draft_revision:2,media_kind:'video',source_video_path:sourceId+'/'+version+'.mp4',render_attempts:0,render_until:null};
const draft={revision:2,platform:'instagram_reels',content_kind:'reels',editorial:false,media_paths:[sourceId+'/original.mp4']};
const receipt={draft_revision:2,platform:draft.platform,state:'published'};
const photo={...job,media_kind:'photo',source_video_path:null};
const photoDraft={...draft,platform:'facebook_feed',content_kind:'photo',editorial:true,media_paths:[id+'/'+version+'.jpg']};
const photoReceipt={...receipt,platform:photoDraft.platform};

test('Story copy selects only exact supported published media, not new artwork',()=>{
 assert.deepEqual(storyCopyPlan(job,draft,receipt,0),{bucket:'ootd-social-media',path:job.source_video_path,mime:'video/mp4',extension:'.mp4',limit:12*1024*1024});
 assert.deepEqual(storyCopyPlan(photo,photoDraft,photoReceipt,0),{bucket:'ootd-instagram-editorial',path:photoDraft.media_paths[0],mime:'image/jpeg',extension:'.jpg',limit:2*1024*1024});
 assert.equal(storyCopyPlan(photo,{...photoDraft,media_paths:[id+'.jpg']},photoReceipt,0)?.path,id+'.jpg');
 assert.equal(storyCopyPlan(job,{...draft,platform:'facebook_reels'},{...receipt,platform:'facebook_reels'},0)?.mime,'video/mp4');
});

test('Story copy rejects stale revisions, unconfirmed delivery, active leases and invalid sources',()=>{
 for(const [j,d,r] of [
  [{...job,render_attempts:5},draft,receipt],
  [{...job,render_until:new Date(60000).toISOString()},draft,receipt],
  [{...job,render_until:'bad'},draft,receipt],
  [job,{...draft,revision:3},receipt],
  [job,draft,{...receipt,draft_revision:3}],
  [job,draft,{...receipt,state:'uncertain'}],
  [job,draft,{...receipt,platform:'facebook_reels'}],
  [{...job,source_video_path:'../clip.mp4'},draft,receipt],
  [job,{...draft,media_paths:[]},receipt],
  [photo,{...photoDraft,platform:'facebook_text',content_kind:'text',media_paths:[]},{...photoReceipt,platform:'facebook_text'}],
  [photo,{...photoDraft,media_paths:[sourceId+'/'+version+'.jpg']},photoReceipt]
 ] as [Parameters<typeof storyCopyPlan>[0],Parameters<typeof storyCopyPlan>[1],Parameters<typeof storyCopyPlan>[2]][])assert.equal(storyCopyPlan(j,d,r,0),null);
});

function fixture(options:{race?:boolean;allowed?:boolean;copyError?:boolean;finish?:boolean;mime?:string;size?:number;missing?:boolean}={}){
 const events:string[]=[],copies:{bucket:string;from:string;to:string}[]=[];
 const io:StoryCopyIO={
  async read(){return options.missing?null:{job,draft,receipt};},
  async probe(){events.push('probe');return {mime:options.mime??'video/mp4',size:options.size??1024};},
  async claim(j,lease,stamp){events.push('claim');assert.equal(j.render_attempts,0);assert.equal(lease,version);assert.equal(stamp,new Date(0).toISOString());return !options.race;},
  async allowed(target,lease){events.push('allowed');assert.equal(target,id);assert.equal(lease,version);return options.allowed!==false;},
  async copy(bucket,from,to){events.push('copy');copies.push({bucket,from,to});return !options.copyError;},
  async finish(target,lease){events.push('finish');assert.equal(target,id);assert.equal(lease,version);return options.finish!==false;}
 };
 return {io,events,copies};
}
test('copy uses one lease and finishes only after successful byte-preserving Storage copy',async()=>{
 const f=fixture();
 assert.equal(await copyStoryWithLease(f.io,id,()=>0,()=>version),true);
 assert.deepEqual(f.events,['probe','claim','allowed','copy','finish']);
 assert.deepEqual(f.copies,[{from:job.source_video_path,bucket:'ootd-social-media',to:id+'/'+version+'.mp4'}]);
 for(const options of [{race:true},{allowed:false},{copyError:true},{finish:false}]){
  const rejected=fixture(options);assert.equal(await copyStoryWithLease(rejected.io,id,()=>0,()=>version),false);
  if(options.race||options.allowed===false)assert.equal(rejected.copies.length,0);
  if(options.copyError)assert.ok(!rejected.events.includes('finish'));
 }
});
test('invalid content and oversized files never acquire a lease',async()=>{
 for(const options of [{mime:'image/jpeg'},{size:13*1024*1024},{size:1},{size:NaN}]){
  const f=fixture(options);assert.equal(await copyStoryWithLease(f.io,id,()=>0,()=>version),false);assert.deepEqual(f.events,['probe']);
 }
});
test('missing jobs and malformed IDs have no side effects',async()=>{
 const f=fixture({missing:true});assert.equal(await copyStoryWithLease(f.io,id,()=>0,()=>version),false);assert.deepEqual(f.events,[]);
 assert.equal(await copyStoryWithLease(f.io,'../invalid',()=>0,()=>version),false);assert.deepEqual(f.events,[]);
});
