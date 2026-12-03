import test from 'node:test';import assert from 'node:assert/strict';
import {prepareThreads,threadsText,validateThreadsMetadata,THREADS_APP,type ThreadsTransport} from '../supabase/functions/ootd-social/threads-adapter';
test('Threads preparation never sends a public request before explicit send',async()=>{
 const calls:{path:string;params:Record<string,string>}[]=[];let n=10;
 const t:ThreadsTransport={get:async()=>({status:'FINISHED'}),post:async(path,params)=>{calls.push({path,params});return {id:String(n++)};},wait:async()=>{}};
 for(const [kind,media] of [['text',[]],['photo',[{url:'https://example.com/a.jpg',type:'photo'}]],['reels',[{url:'https://example.com/a.mp4',type:'video'}]],['multi',[{url:'https://example.com/a.jpg',type:'photo'},{url:'https://example.com/b.jpg',type:'photo'}]]] as const){
  calls.length=0;const send=await prepareThreads(t,'1','Test #afiliasi','OOTDIndonesia',kind,[...media]);
  assert.ok(calls.every(c=>!c.path.endsWith('/threads_publish')&&!('auto_publish_text' in c.params)));await send();assert.equal(calls.filter(c=>c.path.endsWith('/threads_publish')).length,1);
 }
});
test('Threads caption preserves exact affiliate link and disclosure',()=>{assert.equal(threadsText('Gamis #OOTD','https://example.com/a'),'Gamis\n\n#afiliasi\nhttps://example.com/a');assert.throws(()=>threadsText('test https://example.org','https://example.com/a'));});

test('Threads debug metadata without optional Facebook fields is accepted only with required scopes, expiry and user ID',()=>{
 const now=1000000,base={application:'OOTD Studio',user_id:'123',scopes:['threads_basic','threads_content_publish'],expires_at:2000};
 assert.equal(validateThreadsMetadata(base,now).accountId,'123');
 assert.equal(validateThreadsMetadata({...base,app_id:THREADS_APP,is_valid:true},now).expiresAt,new Date(2000000).toISOString());
 assert.equal(validateThreadsMetadata({...base,app_id:'1142690281880683'},now).accountId,'123');
 assert.throws(()=>validateThreadsMetadata({...base,is_valid:false},now),/threads_token_invalid/);
 assert.throws(()=>validateThreadsMetadata({...base,error:{code:190}},now),/threads_token_invalid/);
 assert.throws(()=>validateThreadsMetadata({...base,app_id:'123456'},now),/threads_app_mismatch/);
 assert.throws(()=>validateThreadsMetadata({...base,scopes:['threads_basic']},now),/threads_publish_scope_missing/);
 assert.throws(()=>validateThreadsMetadata({...base,scopes:[]},now),/threads_basic_missing/);
 assert.throws(()=>validateThreadsMetadata({...base,user_id:null},now),/threads_debug_user_missing/);
 assert.throws(()=>validateThreadsMetadata({...base,expires_at:1000},now),/threads_expiry_invalid/);
});
