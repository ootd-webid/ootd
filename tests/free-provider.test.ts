import test from 'node:test';
import assert from 'node:assert/strict';
import {groqPayload,routeGroq,groqTextModel,groqVisionModel} from '../supabase/functions/ootd-caption/free-provider.ts';
const task={contents:[{parts:[{text:'Return JSON {"caption":"test"}'}]}],generationConfig:{maxOutputTokens:120}};
const log=()=>{};
test('free routing sends only to Groq and preserves JSON response contract',async()=>{
 let requests=0;
 const result=await routeGroq(task,{key:'fake',take:async()=>true,log,fetcher:async(input,init)=>{
  requests++;assert.equal(String(input),'https://api.groq.com/openai/v1/chat/completions');
  const body=JSON.parse(String(init?.body));assert.equal(body.model,groqTextModel);assert.equal(body.response_format.type,'json_object');
  return new Response(JSON.stringify({choices:[{finish_reason:'stop',message:{content:'{"caption":"test"}'}}]}),{headers:{'x-ratelimit-limit-requests':'1000','x-ratelimit-limit-tokens':'8000'}});
 }});
 assert.equal(requests,1);assert.equal(result.status,200);assert.equal(result.headers.get('x-ootd-ai-provider'),'groq');assert.equal((await result.json()).candidates[0].content.parts[0].text,'{"caption":"test"}');
});
test('quota denial, missing key, unsupported video and tools never call a provider',async()=>{
 const fail:typeof fetch=async()=>{throw Error('unexpected network');};
 const cfg={key:'fake',take:async()=>false,log,fetcher:fail};
 assert.equal((await routeGroq(task,cfg)).status,429);
 assert.equal((await routeGroq(task,{...cfg,key:''})).status,503);
 assert.equal((await routeGroq({...task,tools:[{}]},cfg)).status,422);
 assert.equal(groqPayload({contents:[{parts:[{inlineData:{mimeType:'video/mp4',data:'AAAA'}}]}]}),null);
});
test('rate limit does not fall back and unexpected plan fails closed',async()=>{
 let calls=0;const cfg={key:'fake',take:async()=>true,log,fetcher:async()=>{calls++;return new Response(null,{status:429});}};
 assert.equal((await routeGroq(task,cfg)).status,429);assert.equal(calls,1);
 assert.equal((await routeGroq(task,{...cfg,fetcher:async()=>new Response('{}',{headers:{'x-ratelimit-limit-requests':'10000','x-ratelimit-limit-tokens':'80000'}})})).status,503);
});
test('vision uses supported model and at most 3 source images',()=>{
 const img={inlineData:{mimeType:'image/webp',data:'AAAA'}};
 const t={contents:[{parts:[{text:'Describe in JSON'},img]}]};
 assert.equal(groqPayload(t)?.model,groqVisionModel);
 assert.equal(groqPayload({contents:[{parts:[img,img,img,img]}]}),null);
});
test('journal structured schema is passed through',()=>{
 const schema={type:'object',properties:{title:{type:'string'}},required:['title'],additionalProperties:false};
 const payload=groqPayload({...task,responseSchema:schema});
 assert.equal(payload?.response_format.type,'json_schema');
 assert.deepEqual(payload?.response_format.json_schema?.schema,schema);
});
