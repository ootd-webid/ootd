import test from 'node:test';
import assert from 'node:assert/strict';
import {purchaseDestination,PurchaseError} from '../lib/purchase-navigation';
const target='https://s.shopee.co.id/example';
const failure=(kind:string)=>(e:unknown)=>e instanceof PurchaseError&&e.kind===kind;
test('purchase retry is limited to a transient failure and keeps the requested marketplace',async()=>{
 let attempts=0;
 const url=await purchaseDestination('gamis','shopee',async(path)=>{assert.equal(path,'/go/gamis?marketplace=shopee');return ++attempts===1?{status:503}:{status:200,url:target};});
 assert.equal(url,target);assert.equal(attempts,2);
 attempts=0;await assert.rejects(purchaseDestination('gamis','shopee',async()=>{attempts++;throw Error('network');}),failure('temporary'));assert.equal(attempts,2);
});
test('missing, throttled, and invalid destinations do not retry',async()=>{
 for(const [status,kind] of [[404,'unavailable'],[429,'temporary'],[403,'invalid']] as const){
  let attempts=0;await assert.rejects(purchaseDestination('gamis','shopee',async()=>{attempts++;return {status};}),failure(kind));assert.equal(attempts,1);
 }
 for(const url of ['https://s.shopee.co.id.evil.invalid/a','https://tokopedia.link/a','http://s.shopee.co.id/a']){
  let attempts=0;await assert.rejects(purchaseDestination('gamis','shopee',async()=>{attempts++;return {status:200,url};}),failure('invalid'));assert.equal(attempts,1);
 }
 await assert.rejects(purchaseDestination('../private','shopee',async()=>{throw Error('must not fetch');}),failure('invalid'));
 await assert.rejects(purchaseDestination('gamis','unknown',async()=>{throw Error('must not fetch');}),failure('invalid'));
});
test('cancellation prevents both late success and retry',async()=>{
 const controller=new AbortController();let attempts=0;
 await assert.rejects(purchaseDestination('gamis','shopee',async(_path,signal)=>{assert.equal(signal,controller.signal);attempts++;controller.abort();return {status:200,url:target};},controller.signal),failure('cancelled'));
 assert.equal(attempts,1);
 await assert.rejects(purchaseDestination('gamis','shopee',async()=>{attempts++;return {status:503};},controller.signal),failure('cancelled'));assert.equal(attempts,1);
});
