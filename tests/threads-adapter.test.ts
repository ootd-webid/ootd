import test from 'node:test';import assert from 'node:assert/strict';
import {prepareThreads,threadsText,type ThreadsTransport} from '../supabase/functions/ootd-social/threads-adapter';
test('Threads preparation never sends a public request before explicit send',async()=>{
 const calls:{path:string;params:Record<string,string>}[]=[];let n=10;
 const t:ThreadsTransport={get:async()=>({status:'FINISHED'}),post:async(path,params)=>{calls.push({path,params});return {id:String(n++)};},wait:async()=>{}};
 for(const [kind,media] of [['text',[]],['photo',[{url:'https://example.com/a.jpg',type:'photo'}]],['reels',[{url:'https://example.com/a.mp4',type:'video'}]],['multi',[{url:'https://example.com/a.jpg',type:'photo'},{url:'https://example.com/b.jpg',type:'photo'}]]] as const){
  calls.length=0;const send=await prepareThreads(t,'1','Test #afiliasi','OOTDIndonesia',kind,[...media]);
  assert.ok(calls.every(c=>!c.path.endsWith('/threads_publish')&&!('auto_publish_text' in c.params)));await send();assert.equal(calls.filter(c=>c.path.endsWith('/threads_publish')).length,1);
 }
});
test('Threads caption preserves exact affiliate link and disclosure',()=>{assert.equal(threadsText('Gamis #OOTD','https://example.com/a'),'Gamis\n\n#afiliasi\nhttps://example.com/a');assert.throws(()=>threadsText('test https://example.org','https://example.com/a'));});
