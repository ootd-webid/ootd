import test from 'node:test';import assert from 'node:assert/strict';
import {facebookStoryReceiptMatches} from '../supabase/functions/ootd-social/story-adapter';
test('Facebook story reconciliation requires exact post ID and explicit published status',()=>{
 for(const status of ['published','PUBLISHED'])assert.equal(facebookStoryReceiptMatches({data:[{post_id:'12_34',status}]},'12_34'),true);
 for(const status of ['ARCHIVED','PROCESSING',null,undefined])assert.equal(facebookStoryReceiptMatches({data:[{post_id:'12_34',status}]},'12_34'),false);
 assert.equal(facebookStoryReceiptMatches({data:[{post_id:'12_35',status:'published'}]},'12_34'),false);
 assert.equal(facebookStoryReceiptMatches({data:[null,{post_id:123,status:'published'}]},'123'),false);
});
