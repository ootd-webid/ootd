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

test('default transport binds global fetch and logs safe correlation stages',async(t)=>{
 const captured:string[]=[];t.mock.method(console,'info',(msg:unknown)=>captured.push(String(msg)));
 let id='';t.mock.method(globalThis,'fetch',async function(this:unknown,_url:unknown,init?:RequestInit){assert.equal(this,globalThis);id=new Headers(init?.headers).get('idempotency-key')??'';return Response.json({sent:true});});
 const result=await contact(req(form()),env);assert.equal(result.status,200);assert.ok(id);
 const logs=captured.map(x=>JSON.parse(x));assert.deepEqual(logs.map(x=>x.stage),['relay_start','relay_http','completed']);assert.ok(logs.every(x=>x.request_id===id));
 assert.doesNotMatch(captured.join(' '),/visitor@example|test-secret|Halo, test/);
});
test('worker distinguishes limiter exception and network failure without leaking error',async(t)=>{
 const logs:string[]=[];t.mock.method(console,'info',(msg:unknown)=>logs.push(String(msg)));
 const fail=async()=>{throw Error('private error test-secret');};
 assert.equal((await contact(req(form()),{...env,CONTACT_LIMITER:{limit:fail}},fail)).status,503);
 assert.equal((await contact(req(form()),env,fail)).status,503);
 assert.deepEqual(logs.map(x=>JSON.parse(x).stage),['rate_limit_exception','relay_start','relay_fetch_exception']);assert.doesNotMatch(logs.join(' '),/private error|test-secret/);
});


test('legacy Worker redirect mode is supported and redirects are never followed',async()=>{
 let calls=0;
 const send:typeof fetch=async (url,init)=>{
  calls++;assert.equal(url,'https://iwpnvfoyjxhgaiegnaza.supabase.co/functions/v1/ootd-contact');
  if(init?.redirect==='error')throw new TypeError('unsupported redirect mode');
  assert.equal(init?.redirect,'manual');
  return new Response(null,{status:307,headers:{Location:'https://other.example/redirect'}});
 };
 const result=await contact(req(form()),env,send);
 assert.equal(result.status,503);assert.equal(calls,1);
 assert.doesNotMatch(await result.text(),/other\.example|test-secret/);
});
