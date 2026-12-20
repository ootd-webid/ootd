import {test} from 'node:test';
import assert from 'node:assert/strict';
import {contact,type ContactEnv} from '../cloudflare/contact';

const limiter={limit:async()=>({success:true})};
const env:ContactEnv={CONTACT_RELAY_SECRET:'test-secret-'.repeat(4),CONTACT_LIMITER:limiter,CONTACT_GLOBAL_LIMITER:limiter};
const form=()=>{const f=new FormData();f.set('name','User');f.set('email','visitor@example.org');f.set('whatsapp','+628123456789');f.set('message','Halo, test pesan.');return f;};
const req=(f:FormData,origin='https://ootd.web.id')=>new Request('https://ootd.web.id/api/contact',{method:'POST',headers:{origin},body:f});
test('contact sends server-side with attachment and private recipient',async()=>{
 const f=form();f.append('attachment',new Blob(['%PDF-1.4'],{type:'application/pdf'}),'message.pdf');
 const send:typeof fetch=async(_,init)=>{
  const payload=JSON.parse(String(init?.body));assert.equal(payload.email,'visitor@example.org');assert.equal(payload.to,undefined);assert.equal(payload.attachments[0].filename,'lampiran-1.pdf');assert.equal(new Headers(init?.headers).get('authorization'),'Bearer '+env.CONTACT_RELAY_SECRET);return Response.json({sent:true});
 };
 const r=await contact(req(f),env,send);assert.equal(r.status,200);assert.doesNotMatch(await r.text(),/hidden|secret/);
});
test('contact rejects unconfigured transport, invalid origin, spam, file spoof and provider failure',async()=>{
 const fail:typeof fetch=async()=>{throw Error('must not call')};
 assert.equal((await contact(req(form()),{},fail)).status,503);
 assert.equal((await contact(req(form(),'https://other.example'),env,fail)).status,403);
 const spam=form();spam.set('website','spam');assert.equal((await contact(req(spam),env,fail)).status,400);
 const spoof=form();spoof.append('attachment',new Blob(['fake'],{type:'image/png'}),'spoof.png');assert.equal((await contact(req(spoof),env,fail)).status,400);
 assert.equal((await contact(req(form()),{...env,CONTACT_LIMITER:{limit:async()=>({success:false})}},fail)).status,429);
 assert.equal((await contact(req(form()),env,async()=>Response.json({error:'rate limit'},{status:429}))).status,503);
});
