import test from 'node:test';
import assert from 'node:assert/strict';
import {storyBucket} from '../supabase/functions/ootd-social/story-source';

const id='00000000-0000-4000-8000-000000000001';
const other='00000000-0000-4000-8000-000000000002';
const path=other+'/'+id+'.mp4';
const shared={id,kind:'video',platform:'instagram_reels',shared_reel:path,asset_path:path};
test('Only a matching private Reel is reusable across Story platforms',()=>{
 for(const platform of ['instagram_reels','facebook_reels'])
  assert.equal(storyBucket({...shared,platform}),'ootd-social-media');
 for(const bad of [{kind:'photo'},{platform:'facebook_feed'},{shared_reel:'different'},
  {shared_reel:null},{asset_path:path+'?x'},{asset_path:'../'+path,shared_reel:'../'+path}])
  assert.equal(storyBucket({...shared,...bad}),null);
});
test('Existing Story copies stay scoped to the original queue',()=>{
 for(const [kind,extension] of [['photo','jpg'],['video','mp4']]){
  const asset_path=id+'/'+other+'.'+extension;
  assert.equal(storyBucket({id,kind,asset_path}),'ootd-story-media');
  assert.equal(storyBucket({id:other,kind,asset_path}),null);
 }
});
