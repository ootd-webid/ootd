import test from 'node:test';
import assert from 'node:assert/strict';
import {persistAcknowledgedReceipt,metaRequestTimeout} from '../supabase/functions/ootd-social/receipt-reliability';
const noWait=async()=>{};
test('receipt write succeeds without further reads or writes',async()=>{
 let writes=0,reads=0;
 assert.equal(await persistAcknowledgedReceipt(async()=>{writes++;return true;},async()=>{reads++;return false;},noWait),true);
 assert.deepEqual([writes,reads],[1,0]);
});
test('lost write response is reconciled through exact receipt readback',async()=>{
 let writes=0,reads=0;
 assert.equal(await persistAcknowledgedReceipt(async()=>{writes++;throw Error('lost response');},async()=>{reads++;return true;},noWait),true);
 assert.deepEqual([writes,reads],[1,1]);
});
test('transient database errors are bounded to two writes',async()=>{
 let writes=0,reads=0,waits=0;
 assert.equal(await persistAcknowledgedReceipt(async()=>{writes++;return writes===2;},async()=>{reads++;throw Error('read failed');},async ms=>{assert.equal(ms,500);waits++;}),true);
 assert.deepEqual([writes,reads,waits],[2,1,1]);
});
test('unknown receipts remain unconfirmed, not synthesized',async()=>{
 let writes=0,reads=0;
 assert.equal(await persistAcknowledgedReceipt(async()=>{writes++;return false;},async()=>{reads++;return false;},noWait),false);
 assert.deepEqual([writes,reads],[2,2]);
});
test('only opted-in final Instagram publish gets the longer timeout',()=>{
 assert.equal(metaRequestTimeout('POST','123/media_publish',true),25000);
 for(const [method,path,opt] of [['POST','123/media_publish',false],['GET','123/media_publish',true],['POST','123/media',true],['POST','123/video_reels',true],['POST','123/comments',true],['POST','123/other/media_publish',true]] as const)
  assert.equal(metaRequestTimeout(method,path,opt),12000);
});
