import test from 'node:test';
import assert from 'node:assert/strict';
import {createDecodedPhotoPool} from '../lib/decoded-photo-pool';

test('foreground shares pending prefetch and reuses decoded exact URL',async()=>{
 let calls=0;let release!:(value:string)=>void;
 const pool=createDecodedPhotoPool<string>(()=>{calls++;return new Promise(resolve=>{release=resolve;});});
 const warm=pool.decode('https://ootd.web.id/thumb/a',true);
 const open=pool.decode('https://ootd.web.id/thumb/a');
 assert.equal(warm,open);
 await Promise.resolve();assert.equal(calls,1);release('decoded');
 assert.equal(await open,'decoded');
 assert.equal(await pool.decode('https://ootd.web.id/thumb/a'),'decoded');
 assert.equal(calls,1);
});
test('expired and evicted entries are loaded again; a changed URL does not reuse old image',async()=>{
 let clock=1000,calls=0;
 const pool=createDecodedPhotoPool(async url=>url+':'+(++calls),()=>clock,2,60);
 assert.equal(await pool.decode('a'),'a:1');
 await pool.decode('b');await pool.decode('a');await pool.decode('c');
 assert.equal(await pool.decode('b'),'b:4');
 clock+=61;
 assert.equal(await pool.decode('b'),'b:5');
 assert.equal(await pool.decode('b?size=full'),'b?size=full:6');
});
test('failed loads can retry and speculative work cannot block foreground',async()=>{
 let calls=0;const pending=new Map<string,(v:string)=>void>();
 const pool=createDecodedPhotoPool<string>(async url=>{calls++;if(url==='bad'&&calls===1)throw Error('decode');return new Promise(resolve=>pending.set(url,resolve));});
 await assert.rejects(pool.decode('bad'));
 const retry=pool.decode('bad');await Promise.resolve();pending.get('bad')!('ok');assert.equal(await retry,'ok');
 const a=pool.decode('a',true),b=pool.decode('b',true);
 await assert.rejects(pool.decode('c',true),/prefetch_busy/);
 const visible=pool.decode('c');await Promise.resolve();
 pending.get('a')!('a');pending.get('b')!('b');pending.get('c')!('c');
 assert.deepEqual(await Promise.all([a,b,visible]),['a','b','c']);
});

test('decoded entries retain full TTL after a slow load',async()=>{
 let clock=1000,calls=0;const pool=createDecodedPhotoPool(async()=>{calls++;clock+=100;return 'photo';},()=>clock,2,60);
 await pool.decode('a');clock+=30;await pool.decode('a');assert.equal(calls,1);
});
