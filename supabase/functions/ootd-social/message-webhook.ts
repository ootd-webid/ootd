import type {SupabaseClient} from 'npm:@supabase/supabase-js@2.89.0';
import {inboundMessages,verifyChallenge,webhookSignature,webhookToken} from './message-policy.ts';
export async function messageAppSecret(db:SupabaseClient){
 const r=await db.rpc('ootd_oauth_config_read',{p_provider:'meta'});const s=r.data?.app_secret;
 if(r.error||typeof s!=='string'||! /^[a-f0-9]{32}$/i.test(s))throw Error('message_app_unavailable');return s;
}
export async function messageSetup(db:SupabaseClient,callback:string){return {callback_url:callback,verify_token:await webhookToken(await messageAppSecret(db))};}
async function bounded(req:Request){
 const reader=req.body?.getReader();if(!reader)throw Error('invalid_body');const chunks:Uint8Array[]=[];let n=0;
 try{for(;;){const r=await reader.read();if(r.done)break;n+=r.value.byteLength;if(n>512*1024){await reader.cancel();throw Error('body_too_large');}chunks.push(r.value);}}finally{reader.releaseLock();}
 const out=new Uint8Array(n);let at=0;for(const x of chunks){out.set(x,at);at+=x.length;}return out;
}
export async function messageWebhook(db:SupabaseClient,req:Request,page:string,ig:string){
 const response=(status:number,body:string)=>new Response(body,{status,headers:{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'}});
 if(req.method!=='GET'&&req.method!=='POST')return response(405,'Method not allowed');
 if(req.method==='POST'&&!/^sha256=[a-f0-9]{64}$/i.test(req.headers.get('x-hub-signature-256')??''))return response(403,'Forbidden');
 try{
  const secret=await messageAppSecret(db);
  if(req.method==='GET'){
   const challenge=await verifyChallenge(secret,new URL(req.url));if(challenge===null)return response(403,'Forbidden');
   const r=await db.from('ootd_message_control').update({verified_at:new Date().toISOString()}).in('provider',['facebook','instagram']);if(r.error)return response(503,'Unavailable');
   return response(200,challenge);
  }
  let raw:Uint8Array<ArrayBuffer>;try{raw=await bounded(req);}catch{return response(413,'Invalid body');}
  if(!await webhookSignature(secret,raw,req.headers.get('x-hub-signature-256')))return response(403,'Forbidden');
  let payload:unknown;try{payload=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw));}catch{return response(400,'Invalid JSON');}
  const rows=inboundMessages(payload,page,ig);if(rows.length){const r=await db.rpc('ootd_message_ingest',{events:rows});if(r.error)return response(503,'Unavailable');}
  return response(200,'EVENT_RECEIVED');
 }catch{return response(503,'Unavailable');}
}
