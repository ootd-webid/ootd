import test from 'node:test';
import assert from 'node:assert/strict';
import {relayContact} from '../supabase/functions/ootd-contact/relay';
const env={secret:'a'.repeat(48),apiKey:'resend-secret',from:'Sender <hello@example.org>',to:'private@example.org'};
const payload={name:'Visitor',email:'visitor@example.org',phone:'',message:'Hello, I have a question.',attachments:[{filename:'lampiran-1.pdf',content:btoa('%PDF-1.4')}]};
const req=(body:unknown=payload,secret=env.secret)=>new Request('https://example.org/functions/v1/ootd-contact',{method:'POST',headers:{authorization:'Bearer '+secret,'Content-Type':'application/json','Idempotency-Key':'12345678-1234-1234-1234-123456789abc'},body:JSON.stringify(body)});
test('relay requires private credential and ignores caller supplied destination',async()=>{
 const fail:typeof fetch=async()=>{throw Error('must not send');};
 assert.equal((await relayContact(req(payload,'wrong'),env,fail)).status,401);
 assert.equal((await relayContact(req(),{...env,apiKey:''},fail)).status,503);
 const result=await relayContact(req({...payload,to:'attacker@example.org'}),env,async(url,init)=>{
  assert.equal(url,'https://api.resend.com/emails');const p=JSON.parse(String(init?.body));assert.deepEqual(p.to,[env.to]);assert.equal(p.from,env.from);assert.equal(p.reply_to,payload.email);assert.equal(p.attachments[0].filename,'lampiran-1.pdf');return Response.json({id:'accepted'});
 });
 assert.equal(result.status,200);assert.deepEqual(await result.json(),{sent:true});
});
test('spoofed attachment and upstream rejection are never reported as sent',async()=>{
 const bad={...payload,attachments:[{filename:'lampiran-1.png',content:btoa('not PNG')}]};
 assert.equal((await relayContact(req(bad),env,async()=>{throw Error('must not send');})).status,400);
 const r=await relayContact(req(),env,async()=>Response.json({error:'unverified sender'},{status:403}));assert.equal(r.status,503);assert.deepEqual(await r.json(),{sent:false});
});
