import test from 'node:test';import assert from 'node:assert/strict';
import {prepareInstagramStory,prepareFacebookStory,confirmFacebookStory} from '../supabase/functions/ootd-social/story-adapter';
import type {MetaTransport} from '../supabase/functions/ootd-social/meta-publisher';
function fixture(status='FINISHED'){const calls:{path:string;params:Record<string,string>}[]=[];const t:MetaTransport={async get(path,params){calls.push({path,params});return {status_code:status};},async post(path,params){calls.push({path,params});return {id:path.endsWith('media_publish')?'456':'123'};},async wait(){},async upload(){throw Error('unexpected upload');}};return {t,calls};}
test('Story container is not public until the explicit send boundary',async()=>{
 const {t,calls}=fixture();const send=await prepareInstagramStory(t,'99','https://example.invalid/story.jpg');
 assert.deepEqual(calls.map(c=>c.path),['99/media','123']);assert.deepEqual(calls[0].params,{media_type:'STORIES',image_url:'https://example.invalid/story.jpg'});
 assert.equal(await send(),'456');assert.equal(calls[2].path,'99/media_publish');
});
test('Unready or rejected story never reaches public send',async()=>{
 for(const state of ['ERROR','EXPIRED','IN_PROGRESS','PUBLISHED']){const {t,calls}=fixture(state);await assert.rejects(()=>prepareInstagramStory(t,'99','https://example.invalid/story.jpg'));assert.ok(!calls.some(c=>c.path.endsWith('media_publish')));}
});


test('Video Story uses video_url and a durable checkpoint without public send',async()=>{
 const {t,calls}=fixture();let saved='';
 const send=await prepareInstagramStory(t,'99','https://example.invalid/story.mp4','video',{save:async id=>{saved=id;}});
 assert.equal(saved,'123');assert.deepEqual(calls[0].params,{media_type:'STORIES',video_url:'https://example.invalid/story.mp4'});
 assert.ok(!calls.some(c=>c.path.endsWith('media_publish')));assert.equal(await send(),'456');
 const second=fixture();const resumed=await prepareInstagramStory(second.t,'99','https://example.invalid/story.mp4','video',{container:saved,save:async()=>{throw Error('unexpected save');}});
 assert.equal(second.calls.length,1);assert.equal(second.calls[0].path,'123');assert.equal(await resumed(),'456');
});


test('Facebook photo Story staging is unpublished and the exact send is separate',async()=>{
 const calls:{path:string;params:Record<string,string>}[]=[];
 const t:MetaTransport={get:async()=>({data:[{post_id:'99_123',status:'PUBLISHED'}]}),post:async(path,params)=>{calls.push({path,params});return path.endsWith('/photos')?{id:'42'}:{success:true,post_id:'99_123'};},upload:async()=>{throw Error('unexpected upload');},wait:async()=>{}};
 let saved='';const send=await prepareFacebookStory(t,'99','https://example.invalid/photo.jpg','photo',{save:async id=>{saved=id;}});
 assert.equal(saved,'42');assert.deepEqual(calls,[{path:'99/photos',params:{published:'false',url:'https://example.invalid/photo.jpg'}}]);
 assert.equal(await send(),'99_123');assert.deepEqual(calls[1],{path:'99/photo_stories',params:{photo_id:'42'}});
 assert.equal(await confirmFacebookStory(t,'99','99_123'),true);assert.equal(await confirmFacebookStory(t,'99','99_456'),false);
});
test('Facebook video Story resumes its uploaded media without starting another session',async()=>{
 const calls:string[]=[];let uploaded=false,ready=false,saved='';
 const t:MetaTransport={get:async()=>({status:{uploading_phase:{status:ready?'complete':'in_progress'}}}),post:async(path,params)=>{calls.push(path+':'+params.upload_phase);return params.upload_phase==='start'?{video_id:'42',upload_url:'https://rupload.facebook.com/video-upload/v27.0/42'}:{success:true,post_id:'99_123'};},upload:async()=>{uploaded=true;},wait:async()=>{}};
 const url='https://example.invalid/video.mp4';
 await assert.rejects(prepareFacebookStory(t,'99',url,'video',{save:async id=>{assert.equal(uploaded,true);saved=id;}}),/story_container_processing/);
 assert.equal(saved,'42');assert.deepEqual(calls,['99/video_stories:start']);
 ready=true;const send=await prepareFacebookStory(t,'99',url,'video',{container:saved,save:async()=>{throw Error('duplicate save');}});
 assert.deepEqual(calls,['99/video_stories:start']);assert.equal(await send(),'99_123');assert.deepEqual(calls,['99/video_stories:start','99/video_stories:finish']);
});
test('Facebook Story read-back does not treat another story, archived or unknown status as proof',async()=>{
 const t:MetaTransport={get:async()=>({data:[{post_id:'99_456',status:'PUBLISHED'},{post_id:'99_123',status:'ARCHIVED'},{post_id:'99_123'}]}),post:async()=>{throw Error('no writes');},upload:async()=>{throw Error('no uploads');},wait:async()=>{}};
 assert.equal(await confirmFacebookStory(t,'99','99_123'),false);
});
