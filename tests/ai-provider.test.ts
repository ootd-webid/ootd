import test from 'node:test';
import assert from 'node:assert/strict';
import {routeAI,openaiPayload,openaiModel} from '../supabase/functions/ootd-caption/provider';
const task={contents:[{parts:[{text:'JSON caption produk'}]}],generationConfig:{maxOutputTokens:350}};
const ok=()=>new Response(JSON.stringify({status:'completed',output:[{type:'message',content:[{type:'output_text',text:'{"caption":"Contoh","hashtags":[]}'}]}]}));
test('cheap OpenAI primary, no paid tools, no stored response',async()=>{
 let geminiCalls=0;
 const r=await routeAI(task,{openaiKey:'fake',geminiConfigured:true,fetcher:async(url,init)=>{assert.equal(url,'https://api.openai.com/v1/responses');const p=JSON.parse(String(init?.body));assert.equal(p.model,openaiModel);assert.equal(p.reasoning.effort,'none');assert.equal(p.store,false);assert.equal(p.max_output_tokens,350);assert.equal(p.tools,undefined);return ok();},gemini:async()=>{geminiCalls++;return new Response('{}');},log:()=>{}});
 assert.equal(r.headers.get('x-ootd-ai-provider'),'openai');assert.equal(geminiCalls,0);assert.equal(JSON.parse((await r.json()).candidates[0].content.parts[0].text).caption,'Contoh');
});
test('fallback on upstream quota, unavailable model and transient errors',async()=>{
 for(const status of [401,403,404,429,503]){
 let calls=0;const r=await routeAI(task,{openaiKey:'fake',geminiConfigured:true,fetcher:async()=>new Response(null,{status}),gemini:async()=>{calls++;return new Response('{}');},log:()=>{}});assert.equal(calls,1);assert.equal(r.headers.get('x-ootd-ai-provider'),'gemini');
 }
});
test('URL context and raw video remain native Gemini; photos route to OpenAI',async()=>{
 assert.equal(openaiPayload({...task,tools:[{url_context:{}}]}),null);
 const video={contents:[{parts:[{inlineData:{mimeType:'video/webm',data:'YWJj'}}]}]};
 assert.equal(openaiPayload(video),null);
 const photo={contents:[{parts:[{inlineData:{mimeType:'image/webp',data:'YWJj'}}]}]};
 const p=openaiPayload(photo)!;assert.deepEqual(p.input[1].content,[{type:'input_image',image_url:'data:image/webp;base64,YWJj',detail:'low'}]);
 const r=await routeAI(video,{openaiKey:'fake',geminiConfigured:true,fetcher:async()=>{throw Error('must not call OpenAI');},gemini:async()=>new Response('{}'),log:()=>{}});
 assert.equal(r.headers.get('x-ootd-ai-provider'),'gemini');
});
test('refusal is not retried on a different provider',async()=>{
 const r=await routeAI(task,{openaiKey:'fake',geminiConfigured:true,fetcher:async()=>new Response(JSON.stringify({status:'completed',output:[{type:'message',content:[{type:'refusal',refusal:'No'}]}]})),gemini:async()=>{throw Error('must not fallback');},log:()=>{}});assert.equal(r.status,422);
});
test('missing OpenAI key falls back; provider quota retained if no backup',async()=>{
 const c={openaiKey:'',geminiConfigured:true,fetcher:async()=>{throw Error('must not call');},gemini:async()=>new Response('{}'),log:()=>{}};
 assert.equal((await routeAI(task,c)).headers.get('x-ootd-ai-provider'),'gemini');
 const r=await routeAI(task,{...c,openaiKey:'fake',geminiConfigured:false,fetcher:async()=>new Response(null,{status:429})});assert.equal(r.status,429);
});
