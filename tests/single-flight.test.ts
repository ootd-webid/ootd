import test from 'node:test';
import assert from 'node:assert/strict';
import {createSingleFlight} from '../lib/single-flight';

test('identical pending reads share one request; different query keys are isolated',async()=>{
 const read=createSingleFlight<string[]>();let calls=0;let release!:(v:string[])=>void;
 const first=read('/products?offset=0',()=>{calls++;return new Promise(resolve=>{release=resolve;});});
 const duplicate=read('/products?offset=0',async()=>{calls++;return ['unexpected'];});
 assert.equal(first,duplicate);
 assert.deepEqual(await read('/products?offset=12',async()=>{calls++;return ['next'];}),['next']);
 release(['first']);assert.deepEqual(await duplicate,['first']);assert.equal(calls,2);
 assert.deepEqual(await read('/products?offset=0',async()=>{calls++;return ['fresh'];}),['fresh']);assert.equal(calls,3);
});
test('a failed or synchronously thrown read does not poison later attempts',async()=>{
 const read=createSingleFlight<number>();
 const bad=read('/categories',()=>{throw Error('network');});
 assert.equal(bad,read('/categories',async()=>123));
 await assert.rejects(bad,/network/);
 assert.equal(await read('/categories',async()=>7),7);
});
