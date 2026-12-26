import test from 'node:test';import assert from 'node:assert/strict';
import {prepareThreads,threadsText,validateThreadsMetadata,threadsContainerRetryable,threadsRetryReason,threadsErrorDiagnostic,THREADS_APP,type ThreadsTransport} from '../supabase/functions/ootd-social/threads-adapter';
test('Threads preparation never sends a public request before explicit send',async()=>{
 const calls:{path:string;params:Record<string,string>}[]=[];let n=10;
 const t:ThreadsTransport={get:async()=>({status:'FINISHED'}),post:async(path,params)=>{calls.push({path,params});return {id:String(n++)};},wait:async()=>{}};
 for(const [kind,media] of [['text',[]],['photo',[{url:'https://example.com/a.jpg',type:'photo'}]],['reels',[{url:'https://example.com/a.mp4',type:'video'}]],['multi',[{url:'https://example.com/a.jpg',type:'photo'},{url:'https://example.com/b.jpg',type:'photo'}]]] as const){
  calls.length=0;const send=await prepareThreads(t,'1','Test #AFILIASI','OOTDIndonesia',kind,[...media]);
  assert.ok(calls.some(call=>call.params.text==='Test'));
  assert.ok(calls.every(call=>!/iklan|komisi|afiliasi|affiliate/i.test(call.params.text??'')));
  assert.ok(calls.every(c=>!c.path.endsWith('/threads_publish')&&!('auto_publish_text' in c.params)));await send();assert.equal(calls.filter(c=>c.path.endsWith('/threads_publish')).length,1);
 }
});
test('Threads caption preserves exact affiliate link and internal marker',()=>{assert.equal(threadsText('Gamis #OOTD','https://example.com/a'),'Gamis\n\n#afiliasi\nhttps://example.com/a');assert.throws(()=>threadsText('test https://example.org','https://example.com/a'));});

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

test('slow video saves container before polling and resumes without another create or premature publish',async()=>{
 const posts:{path:string;params:Record<string,string>}[]=[];let saved:string|undefined;let polls=0,ready=false;
 const t:ThreadsTransport={get:async(path)=>{assert.equal(path,'42');assert.equal(saved,'42');polls++;return {status:ready?'FINISHED':'IN_PROGRESS'};},post:async(path,params)=>{posts.push({path,params});return {id:path.endsWith('/threads_publish')?'99':'42'};},wait:async()=>{}};
 const media=[{url:'https://example.com/video.mp4',type:'video' as const}];
 await assert.rejects(prepareThreads(t,'1','Caption','OOTD','reels',media,{save:async id=>{saved=id;}}),/threads_container_processing/);
 assert.equal(polls,12);assert.equal(posts.length,1);assert.equal(saved,'42');
 ready=true;
 const send=await prepareThreads(t,'1','Caption','OOTD','reels',media,{container:saved,save:async()=>{throw Error('duplicate container');}});
 assert.equal(posts.length,1);assert.equal(await send(),'99');assert.equal(posts.length,2);assert.equal(posts[1].params.creation_id,'42');
});
test('terminal video status never publishes or creates a replacement',async()=>{
 for(const status of ['ERROR','EXPIRED','PUBLISHED','UNKNOWN']){
  const t:ThreadsTransport={get:async()=>({status}),post:async()=>{throw Error('unexpected POST');},wait:async()=>{}};
  await assert.rejects(prepareThreads(t,'1','Caption','OOTD','reels',[{url:'https://example.com/video.mp4',type:'video'}],{container:'42',save:async()=>{throw Error('unexpected save');}}),/threads_container_rejected/);
 }
});
test('video checkpoint save failure stops before polling and publishing',async()=>{
 const t:ThreadsTransport={get:async()=>{throw Error('unexpected poll');},post:async()=>({id:'42'}),wait:async()=>{}};
 await assert.rejects(prepareThreads(t,'1','Caption','OOTD','reels',[{url:'https://example.com/video.mp4',type:'video'}],{save:async()=>{throw Error('checkpoint write failed');}}),/checkpoint write failed/);
});
test('only transient pre-send errors can defer the known container',()=>{
 for(const code of ['threads_container_processing','threads_network_error','threads_response_invalid','threads_http_429','threads_http_503'])assert.equal(threadsContainerRetryable(code),true);
 for(const code of ['threads_container_rejected','threads_http_401','threads_http_403','threads_container_payload_changed','threads_receipt_missing'])assert.equal(threadsContainerRetryable(code),false);
});

test('Threads publish error diagnostics retain safe codes and categories, never raw content',()=>{
 const detail=threadsErrorDiagnostic(500,{error:{code:1,error_subcode:2207026,is_transient:true,fbtrace_id:'AZ_123',message:'Internal error: access_token=SECRET https://example.test/private',extra:'PRIVATE'}});
 assert.deepEqual(detail,{http_status:500,meta_code:1,meta_subcode:2207026,transient:true,trace_id:'AZ_123',category:'temporary_or_internal'});
 assert.doesNotMatch(JSON.stringify(detail),/SECRET|PRIVATE|example/);
 const malformed=threadsErrorDiagnostic(500,{error:{code:'1',error_subcode:{},fbtrace_id:'https://example.test',message:'Unsupported media format'}});
 assert.equal(malformed.category,'media_validation');assert.equal(malformed.meta_code,null);assert.equal(malformed.trace_id,null);
 assert.equal(threadsErrorDiagnostic(502,null).category,'unclassified');
 assert.equal(threadsErrorDiagnostic(400,{error:{message:'Container already published'}}).category,'already_published');
});

test('video readiness must remain FINISHED before public send',async()=>{
 for(const second of ['IN_PROGRESS','PUBLISHED','ERROR']){
  let polls=0,posts=0,waits=0;
  const t:ThreadsTransport={get:async()=>({status:++polls===1?'FINISHED':second}),post:async()=>{posts++;return {id:'42'};},wait:async ms=>{assert.equal(ms,10000);waits++;}};
  await assert.rejects(prepareThreads(t,'1','Caption','OOTD','reels',[{url:'https://example.com/v.mp4',type:'video'}],{container:'42',save:async()=>{throw Error('duplicate');}}),/threads_container_(processing|rejected)/);
  assert.equal(posts,0);assert.equal(waits,1);
 }
});

test('Threads pre-send media failures use supported bounded retry reason',()=>{
 for(const code of ['media_probe_network','media_unavailable','social_rendition_pending','media_lookup_failed','catalog_lookup_failed']){
  assert.equal(threadsContainerRetryable(code),true);
  assert.equal(threadsRetryReason(code),'threads_network_error');
 }
 for(const code of ['media_mime_mismatch','product_changed','threads_receipt_missing']){
  assert.equal(threadsContainerRetryable(code),false);
  assert.equal(threadsRetryReason(code),code);
 }
});

test('text readiness is double-checked before a public send',async()=>{
 let polls=0,posts=0;
 const t:ThreadsTransport={get:async()=>({status:++polls===1?'FINISHED':'IN_PROGRESS'}),post:async()=>{posts++;return {id:'42'};},wait:async ms=>assert.equal(ms,5000)};
 await assert.rejects(prepareThreads(t,'1','Caption','OOTD','text',[]),/threads_container_processing/);
 assert.equal(posts,1);assert.equal(polls,2);
 assert.equal(threadsErrorDiagnostic(400,{error:{code:24,error_subcode:4279009}}).category,'media_not_found');
});

test('Threads product links belong only to a reply to the published root',async()=>{
 const calls:Record<string,string>[]=[];
 const t:ThreadsTransport={get:async()=>({status:'FINISHED'}),post:async(_,params)=>{calls.push(params);return {id:String(10+calls.length)};},wait:async()=>{}};
 const root=await prepareThreads(t,'99','Pilih warna apa?','','photo',[{url:'https://example.com/a.jpg',type:'photo'}]);
 const parent=await root();
 const reply=await prepareThreads(t,'99','Beli di sini: https://example.com/item','','text',[],undefined,parent);
 assert.equal(calls[0].text,'Pilih warna apa?');
 assert.equal(calls[0].reply_to_id,undefined);
 assert.equal(calls[2].reply_to_id,parent);
 assert.equal(calls[2].media_type,'TEXT');
 assert.match(calls[2].text,/example.com\/item/);
 await reply();
 assert.equal(calls.length,4);
});
