import test from 'node:test';import assert from 'node:assert/strict';
import {prepareInstagramStory} from '../supabase/functions/ootd-social/story-adapter';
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
