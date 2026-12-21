import test from 'node:test';
import assert from 'node:assert/strict';
import {plannerGeminiKeys,plannerGeminiRequest,isAutomationGeminiText,automationGeminiResponse} from '../supabase/functions/ootd-caption/planner-gemini';
import {isPlannerVoice,plannerVoices,plannerSpeechPayload,readPlannerWav,validSpeechText} from '../supabase/functions/ootd-caption/planner-voice';
test('read only the two intended Gemini secrets; support space/underscore names and deduplicate',()=>{
 const values:Record<string,string>={'GEMINI API KEY HH123':' first ','GEMINI_API_KEY_YABINTA':'second','GEMINI_API_KEY':'unrelated'};
 assert.deepEqual(plannerGeminiKeys(n=>values[n]??''),['first','second']);
 assert.deepEqual(plannerGeminiKeys(()=> 'same'),['same']);
});
test('audio starts on alternate key, retries 429 once and charges quota per actual attempt',async()=>{
 const keys:string[]=[];let quota=0;
 const fetcher:typeof fetch=async(_url,init)=>{keys.push(new Headers(init?.headers).get('x-goog-api-key')!);return keys.length===1?new Response(null,{status:429}):Response.json({done:true});};
 const result=await plannerGeminiRequest({keys:['first','second'],variant:0,kind:'audio',endpoint:'https://example.invalid',payload:{},take:async()=>{quota++;return true;},fetcher});
 assert.deepEqual(keys,['second','first']);assert.equal(quota,2);assert.deepEqual(result,{ok:true,body:{done:true}});
});
test('no request if quota exhausted; never retry ambiguous network failure',async()=>{
 let calls=0;const fetcher:typeof fetch=async()=>{calls++;throw Error('timeout');};
 const args={keys:['first','second'],variant:0,kind:'text' as const,endpoint:'https://example.invalid',payload:{},fetcher};
 assert.deepEqual(await plannerGeminiRequest({...args,take:async()=>false}),{ok:false,reason:'quota'});assert.equal(calls,0);
 assert.deepEqual(await plannerGeminiRequest({...args,take:async()=>true}),{ok:false,reason:'unavailable'});assert.equal(calls,1);
});
test('all 30 documented voices, style stays separate from transcript, WAV only',()=>{
 assert.equal(Object.keys(plannerVoices).length,30);assert.equal(isPlannerVoice('Achird'),true);assert.equal(isPlannerVoice('constructor'),false);
 const payload=plannerSpeechPayload('Halo dunia','Ceria','Kore');assert.equal(payload.model,'gemini-3.8-flash-lite-tts');assert.equal(payload.input[0].content[0].text,'Halo dunia');assert.equal(payload.input[0].content[0].annotations[0].style,'Ceria');
 assert.equal(payload.generation_config.speech_config[0].voice,'Kore');
 const wav=btoa('RIFF'+String.fromCharCode(40,0,0,0)+'WAVE'+'x'.repeat(48));
 assert.equal(readPlannerWav({steps:[{type:'model_output',content:[{type:'audio',data:wav}]}]}),wav);
 assert.equal(readPlannerWav({steps:[{type:'model_output',content:[{type:'audio',data:btoa('not a wav'.repeat(10))}]}]}),null);
 assert.equal(validSpeechText('kata '.repeat(30),15),true);assert.equal(validSpeechText('<laugh> '+'kata '.repeat(30),15),false);
});

test('automation Gemini accepts only allowlisted text JSON and bounded alternate keys',async()=>{
 const endpoint='https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent';
 const payload={contents:[{parts:[{text:'caption'}]}],generationConfig:{responseMimeType:'application/json'}};
 assert.equal(isAutomationGeminiText(endpoint,payload),true);
 assert.equal(isAutomationGeminiText(endpoint.replace('flash-lite','pro'),payload),false);
 assert.equal(isAutomationGeminiText(endpoint,{...payload,tools:[{url_context:{}}]}),false);
 let calls=0;const fetcher:typeof fetch=async()=>{calls++;return calls===1?new Response(null,{status:429}):Response.json({candidates:[{finishReason:'STOP',content:{parts:[{text:'{"caption":"Test"}'}]}}]});};
 const opts={keys:['first','second'],variant:0,endpoint,payload,take:async()=>true,fetcher};
 const r=await automationGeminiResponse(opts);
 assert.equal(r.status,200);assert.equal(r.headers.get('x-ootd-ai-provider'),'gemini');assert.equal(calls,2);
 const denied=await automationGeminiResponse({...opts,take:async()=>false});assert.equal(denied.status,429);assert.equal(calls,2);
});
