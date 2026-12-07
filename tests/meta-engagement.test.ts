import test from 'node:test';import assert from 'node:assert/strict';
import {count,summaryCount,readEngagement,type EngagementReceipt} from '../supabase/functions/ootd-social/meta-engagement';
const base:EngagementReceipt={queue_id:'a',platform:'facebook_feed',slot:'2026-12-08T12:00:00Z',published_at:null,remote_id:'123_456'};
test('zero is a real count; unavailable and invalid counts stay null',()=>{
 for(const v of [null,undefined,'0',-1,Infinity,2.1])assert.equal(count(v),null);
 assert.equal(count(0),0);assert.equal(summaryCount({summary:{total_count:7}}),7);
 assert.equal(summaryCount({data:[]}),null);
});
test('Facebook errors are isolated per counter; only allowed read endpoints are called',async()=>{
 const calls:string[]=[];
 const row=await readEngagement(base,['pages_read_engagement','pages_read_user_content'],async(path)=>{calls.push(path);if(path.endsWith('/comments'))throw Error('private provider failure');return {summary:{total_count:3}};});
 assert.deepEqual(calls,['123_456/reactions','123_456/comments']);assert.equal(row.reactions,3);assert.equal(row.comments,null);assert.equal(row.state,'partial');
 const denied=await readEngagement(base,[],async()=>{throw Error('must not call');});assert.equal(denied.state,'permission_missing');
});
test('Instagram requires matching provider receipt and preserves zero',async()=>{
 const receipt={...base,platform:'instagram_feed',remote_id:'456'};
 const row=await readEngagement(receipt,['instagram_basic'],async()=>({id:'456',like_count:0,comments_count:2}));
 assert.equal(row.reactions,0);assert.equal(row.comments,2);assert.equal(row.state,'measured');
 const wrong=await readEngagement(receipt,['instagram_basic'],async()=>({id:'999',like_count:40,comments_count:2}));assert.equal(wrong.state,'unavailable');
 const invalid=await readEngagement({...receipt,remote_id:'abc/path'},['instagram_basic'],async()=>{throw Error('must not call');});assert.equal(invalid.state,'unavailable');
});
