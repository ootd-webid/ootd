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
