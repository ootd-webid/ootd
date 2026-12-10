import test from 'node:test';
import assert from 'node:assert/strict';
import {copyStoryMedia} from '../scripts/story-artwork.mjs';

const job={id:'00000000-0000-4000-8000-000000000001',lease:'00000000-0000-4000-8000-000000000002'};
test('Story uploads the exact source bytes for both photos and video',async()=>{
 for(const [kind,mime] of [['photo','image/jpeg'],['video','video/mp4']]){
  const original=Buffer.from([1,7,11,3]);
  const source={...job,kind};
  let uploads=0;
  await copyStoryMedia(source,async (received:typeof source)=>{assert.equal(received,source);return original;},async(action:string, headers:Record<string,unknown>|undefined, bytes:Buffer)=>{
   uploads++;
   assert.equal(action,'story-upload');
   assert.equal(headers?.['Content-Type'],mime);
   assert.equal(headers?.['Content-Length'],String(original.length));
   assert.equal(bytes,original);
  });
  assert.equal(uploads,1);
 }
});
test('Story does not synthesize artwork for a text-only post',async()=>{
 await assert.rejects(copyStoryMedia({...job,kind:'text'},async()=>assert.fail('download'),async()=>assert.fail('upload')),/story_job_invalid/);
});
