import test from 'node:test';
import assert from 'node:assert/strict';
import {coverModel,coverPrompt,webp,imageForm,fidelityPass,fidelityPayload} from '../supabase/functions/ootd-cover/model';
const fake=new Uint8Array([82,73,70,70,0,0,0,0,87,69,66,80,0,0,0,0]);
const response=(value:string)=>({status:'completed',output:[{type:'message',content:[{type:'output_text',text:value}]}]});
test('cover generation is reference-based and produces a single compressed webp',()=>{
 assert.ok(webp(fake));assert.ok(!webp(new Uint8Array(16)));
 const f=imageForm(new Blob([fake],{type:'image/webp'}));
 assert.equal(f.get('model'),coverModel);assert.equal(f.get('n'),'1');assert.equal(f.get('output_format'),'webp');assert.ok(f.get('image[]') instanceof Blob);
 assert.match(coverPrompt,/Preserve exact product color/);
 assert.throws(()=>imageForm(new Blob(['invalid'],{type:'image/jpeg'})),/source_invalid/);
});
test('fidelity requires explicit success and refuses malformed, negative, or incomplete results',()=>{
 assert.ok(fidelityPass(response('{"pass":true}')));
 for(const value of ['{"pass":false}','{"pass":"true"}','not json','{}'])assert.equal(fidelityPass(response(value)),false);
 assert.equal(fidelityPass({...response('{"pass":true}'),status:'incomplete'}),false);
 assert.equal(fidelityPass({status:'completed',output:[{type:'message',content:[{type:'refusal'}]}]}),false);
 const payload=fidelityPayload(fake,fake);assert.equal(payload.store,false);assert.equal(payload.input[1].content.length,3);
});
