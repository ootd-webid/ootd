import test from 'node:test';
import assert from 'node:assert/strict';
import {visiblePoll,type PollRuntime} from '../lib/visible-poll';
function fixture(){
 let clock=0,visible=true,online=true,handler=()=>{},timer:{fn:()=>void;due:number}|null=null,subscribed=false;
 const runtime:PollRuntime={now:()=>clock,visible:()=>visible,online:()=>online,schedule:(fn,ms)=>{const t={fn,due:clock+ms};timer=t;return()=>{if(timer===t)timer=null;};},subscribe:fn=>{handler=fn;subscribed=true;return()=>{subscribed=false;handler=()=>{};};}};
 return {runtime,connectivity(v:boolean){online=v;handler();},visibility(v:boolean){visible=v;handler();},advance(ms:number){clock+=ms;const t=timer;if(t&&t.due<=clock){timer=null;t.fn();}},hasTimer:()=>!!timer,subscribed:()=>subscribed};
}
const flush=async()=>{await Promise.resolve();await Promise.resolve();};
test('poll pauses when hidden and refreshes once when due on return',async()=>{
 const f=fixture();let n=0;const stop=visiblePoll(async()=>{n++;},f.runtime,100);
 await flush();assert.equal(n,1);assert.ok(f.hasTimer());
 f.visibility(false);assert.equal(f.hasTimer(),false);f.advance(500);assert.equal(n,1);
 f.visibility(true);f.advance(0);await flush();assert.equal(n,2);
 f.advance(50);f.visibility(false);f.visibility(true);f.advance(0);assert.equal(n,2);
 f.advance(50);await flush();assert.equal(n,3);
 stop();assert.equal(f.hasTimer(),false);assert.equal(f.subscribed(),false);f.advance(500);assert.equal(n,3);
});
test('hidden initial load waits for visibility and long reads do not overlap',async()=>{
 const f=fixture();f.visibility(false);let n=0;let release=()=>{};const stop=visiblePoll(()=>{n++;return new Promise<void>(r=>{release=r;});},f.runtime,100);
 assert.equal(n,0);assert.equal(f.hasTimer(),false);
 f.visibility(true);f.advance(0);assert.equal(n,1);f.advance(500);f.visibility(false);f.visibility(true);f.advance(0);assert.equal(n,1);
 release();await flush();f.advance(0);assert.equal(n,2);stop();release();await flush();assert.equal(f.hasTimer(),false);
});
test('failed read is handled and does not disable next refresh',async()=>{
 const f=fixture();let n=0,errors=0;const stop=visiblePoll(async()=>{n++;if(n===1)throw Error('fixture');},f.runtime,100,()=>{errors++;});await flush();assert.equal(errors,1);f.advance(100);await flush();assert.equal(n,2);stop();
});

test('offline reports suspend timers and recover once when online and visible',async()=>{
 const f=fixture();f.connectivity(false);let reads=0;
 const stop=visiblePoll(async()=>{reads++;},f.runtime,100);
 assert.equal(reads,0);assert.equal(f.hasTimer(),false);
 f.connectivity(true);f.advance(0);await flush();assert.equal(reads,1);
 f.advance(40);f.connectivity(false);assert.equal(f.hasTimer(),false);
 f.advance(500);assert.equal(reads,1);
 f.visibility(false);f.connectivity(true);f.advance(0);assert.equal(reads,1);
 f.visibility(true);f.advance(0);await flush();assert.equal(reads,2);
 f.connectivity(false);f.connectivity(true);f.advance(0);assert.equal(reads,2);
 f.advance(100);await flush();assert.equal(reads,3);
 stop();assert.equal(f.hasTimer(),false);
});
