import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readBoundedBody} from '../lib/bounded-body';
test('bounded media reads valid bytes, rejects empty and declared oversize',async()=>{
 assert.deepEqual(await readBoundedBody(new Response(new Uint8Array([1,2,3])),3),new Uint8Array([1,2,3]));
 assert.equal(await readBoundedBody(new Response(null),3),null);
 assert.equal(await readBoundedBody(new Response('x',{headers:{'content-length':'999'}}),3),null);
});
test('streaming limit cancels oversized response even without content-length',async()=>{
 let cancelled=false;
 const body=new ReadableStream<Uint8Array>({pull(c){c.enqueue(new Uint8Array(4));},cancel(){cancelled=true;}});
 assert.equal(await readBoundedBody(new Response(body),5),null);assert.equal(cancelled,true);
});
