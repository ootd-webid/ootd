import test from 'node:test';
import assert from 'node:assert/strict';
import {storyCopyPlan,copyPublishedStory} from '../supabase/functions/ootd-social/story-copy';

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
 ] as const)assert.equal(storyCopyPlan(j,d,r,0),null);
});

function fixture(options:{race?:boolean;allowed?:boolean;copyError?:boolean;finish?:boolean;job?:typeof job|typeof photo;draft?:typeof draft;receipt?:typeof receipt}={}){
 const events:string[]=[],copies:{bucket:string;from:string;to:string;destinationBucket:string}[]=[];
 const rows:Record<string,unknown>={ootd_story_jobs:options.job??job,ootd_social_queue:options.draft??draft,ootd_social_publications:options.receipt??receipt};
 let lease='',updated=false;
 const db={
  from(table:string){
   let writing=false;
   const q={
    select(){return q;},eq(){return q;},is(){return q;},or(){return q;},
    update(values:{render_lease:string;render_attempts:number}){writing=true;updated=true;lease=values.render_lease;events.push('claim');assert.equal(values.render_attempts,1);return q;},
    async maybeSingle(){return {error:null,data:writing?(options.race?null:{queue_id:id}):rows[table]};}
   };
   return q;
  },
  storage:{from(bucket:string){return {
   async createSignedUrl(){events.push('sign');return {data:{signedUrl:'https://example.invalid/fixture'},error:null};},
   async copy(from:string,to:string,opts:{destinationBucket:string}){events.push('copy');copies.push({bucket,from,to,destinationBucket:opts.destinationBucket});return {error:options.copyError?Error('copy failed'):null};}
  };}},
  async rpc(name:string,params:{target:string;claim:string}){
   assert.equal(params.target,id);assert.equal(params.claim,lease);assert.ok(updated);events.push(name);
   return {error:null,data:name==='ootd_story_render_allowed'?options.allowed!==false:options.finish!==false};
  }
 };
 return {db:db as unknown as Parameters<typeof copyPublishedStory>[0],events,copies};
}
test('private Storage copy uses one lease and finishes only after a successful byte-preserving copy',async t=>{
 t.mock.method(globalThis,'fetch',async()=>new Response(null,{headers:{'content-type':'video/mp4','content-length':'1024'}}));
 const f=fixture();
 assert.equal(await copyPublishedStory(f.db,id),true);
 assert.deepEqual(f.events,['sign','claim','ootd_story_render_allowed','copy','ootd_story_render_finish']);
 assert.equal(f.copies.length,1);assert.equal(f.copies[0].from,job.source_video_path);
 assert.equal(f.copies[0].bucket,'ootd-social-media');assert.equal(f.copies[0].destinationBucket,'ootd-story-media');
 assert.match(f.copies[0].to,new RegExp('^'+id+'/[a-f0-9-]{36}\\.mp4$'));
 for(const options of [{race:true},{allowed:false},{copyError:true},{finish:false}]){
  const rejected=fixture(options);assert.equal(await copyPublishedStory(rejected.db,id),false);
  if(options.race||options.allowed===false)assert.equal(rejected.copies.length,0);
  if(options.copyError)assert.ok(!rejected.events.includes('ootd_story_render_finish'));
 }
});
test('invalid content or oversized files never acquire a lease',async t=>{
 for(const [mime,size] of [['image/jpeg','1024'],['video/mp4',String(13*1024*1024)]]){
  const mock=t.mock.method(globalThis,'fetch',async()=>new Response(null,{headers:{'content-type':mime,'content-length':size}}));
  const f=fixture();assert.equal(await copyPublishedStory(f.db,id),false);assert.deepEqual(f.events,['sign']);mock.mock.restore();
 }
});
