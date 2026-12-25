import test from 'node:test';
import assert from 'node:assert/strict';
import {webhookToken,webhookSignature,verifyChallenge,inboundMessages,messageDecision,productReply} from '../supabase/functions/ootd-social/message-policy';
test('challenge and raw HMAC verification reject spoofed requests',async()=>{
 const secret='a'.repeat(32),token=await webhookToken(secret),u=new URL('https://example.test/?hub.mode=subscribe&hub.challenge=123&hub.verify_token='+token);
 assert.equal(await verifyChallenge(secret,u),'123');assert.equal(await verifyChallenge('b'.repeat(32),u),null);
 const bytes=new TextEncoder().encode('{"object":"page"}');
 const k=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const sig='sha256='+Buffer.from(await crypto.subtle.sign('HMAC',k,bytes)).toString('hex');
 assert.equal(await webhookSignature(secret,bytes,sig),true);assert.equal(await webhookSignature(secret,new TextEncoder().encode('{}'),sig),false);assert.equal(await webhookSignature(secret,bytes,null),false);
});
test('only inbound account-bound messages are queued; echoes and personal details are separated',()=>{
 const now=Date.now(),event={sender:{id:'9'},recipient:{id:'1'},timestamp:now,message:{mid:'m_1',text:'Halo'}};
 const make=(e:unknown)=>({object:'page',entry:[{id:'1',messaging:[e]}]});
 assert.equal(inboundMessages(make(event),'1','2',now)[0].body,'Halo');
 assert.equal(inboundMessages(make({...event,recipient:{id:'8'}}),'1','2',now).length,0);
 assert.equal(inboundMessages(make({...event,timestamp:now-86400000}),'1','2',now).length,0);
 assert.equal(inboundMessages(make({...event,message:{mid:'m_2',text:'081234567890'}}),'1','2',now)[0].body,null);
 assert.equal(inboundMessages(make({...event,sender:{id:'1'},recipient:{id:'9'},message:{mid:'m_3',is_echo:true}}),'1','2',now)[0].kind,'echo');
});
test('no invented product links or answer to ambiguous or sensitive questions',()=>{
 assert.equal(messageDecision('Halo kak').reason,'greeting');
 assert.equal(messageDecision('link produk Lorra Blouse').query,'Lorra Blouse');
 assert.equal(messageDecision('link produk yang tadi').reply,null);
 assert.equal(messageDecision('berapa harga gamis').reply,null);
 assert.equal(productReply('Produk','https://evil.test'),null);
 assert.match(productReply('Lorra','https://s.shopee.co.id/test')!,/Link komisi/);
});

import {reviewIntent} from '../supabase/functions/ootd-social/engagement-intent';
import {commentDecision} from '../supabase/functions/ootd-social/comment-policy';
test('review intent prioritizes privacy and complaints over product links and never grants send permission',()=>{
 assert.equal(reviewIntent('Link produk Lorra Blouse'),'product_link');
 assert.equal(reviewIntent('Warna biru tersedia?'),'product_detail');
 assert.equal(reviewIntent('Pesanan saya belum sampai'),'complaint');
 assert.equal(reviewIntent('Cek resi paket'),'order');
 assert.equal(reviewIntent('link produk nomor telepon'),'sensitive');
 for(const body of ['link produk password','link produk barang rusak','link produk ini','Harga gamis?','Cek resi paket']){
  assert.equal(messageDecision(body).reply,null);assert.equal(messageDecision(body).query,null);
 }
 assert.equal(messageDecision('link produk barang rusak').reason,'review_complaint');
 assert.equal(productReply('Produk','https://shopee.co.id/'),null);
 assert.equal(commentDecision('Barang rusak, refund belum masuk','42').excerpt,'[Komentar perlu diperiksa di platform]');
});
test('inbound complaints and personal data are not persisted as message text',()=>{
 const now=Date.now();
 for(const body of ['Barang rusak','Kecewa','Nomor telepon saya']){
  const payload={object:'page',entry:[{id:'1',messaging:[{sender:{id:'9'},recipient:{id:'1'},timestamp:now,message:{mid:'m_4',text:body}}]}]};
  assert.equal(inboundMessages(payload,'1','2',now)[0].body,null);
 }
});
