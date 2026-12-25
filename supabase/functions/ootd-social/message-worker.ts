import type {SupabaseClient} from 'npm:@supabase/supabase-js@2.89.0';
import {messageDecision,productReply} from './message-policy.ts';
export const messageScopes:Record<string,string[]>={facebook:['pages_messaging','pages_manage_metadata'],instagram:['instagram_basic','instagram_manage_messages','pages_manage_metadata']};
type Auth=(revision:number,provider:string)=>Promise<{token:string;account:string;graph:string;scopes:string[]}>;
export async function messageWorker(db:SupabaseClient,ticket:string,authorize:Auth){
 const claim=await db.rpc('ootd_message_claim',{p_ticket:ticket});if(claim.error||!claim.data)return false;
 const j=claim.data;let began=false;
 const finish=async(state:string,reason:string)=>{const r=await db.rpc('ootd_message_finish',{p_ticket:ticket,p_state:state,p_reason:reason});return !r.error&&r.data===true;};
 try{
  if(!Number.isSafeInteger(j.connection_revision)||!messageScopes[j.provider])return await finish('review','connection_unavailable');
  const a=await authorize(j.connection_revision,j.provider);
  if(!messageScopes[j.provider].every(x=>a.scopes.includes(x)))return await finish('review','permission_missing');
  const decision=messageDecision(j.body);let reply=decision.reply;
  if(decision.query){
   const p=await db.from('products').select('name,affiliate_url').eq('status','active').is('deleted_at',null).ilike('name','%'+decision.query+'%').limit(2);
   if(p.error)return await finish('review','catalog_unavailable');
   if(!p.data?.length)return await finish('review','product_not_found');
   if(p.data.length!==1)return await finish('review','product_ambiguous');
   reply=productReply(p.data[0].name,p.data[0].affiliate_url);
   if(!reply)return await finish('review','product_link_invalid');
  }
  if(!reply)return await finish('review',decision.reason.startsWith('review_')?decision.reason:'manual_review');
  if(typeof j.sender!=='string'||!/^\d{1,100}$/.test(j.sender)||!/^\d{1,100}$/.test(a.account))return await finish('review','identity_invalid');
  const gate=await db.rpc('ootd_message_begin',{p_ticket:ticket});if(gate.error||gate.data!==true)return await finish('review','send_blocked');
  began=true;
  const r=await fetch(new URL(a.account+'/messages',a.graph),{method:'POST',headers:{Authorization:'Bearer '+a.token,'Content-Type':'application/json'},body:JSON.stringify({recipient:{id:j.sender},message_type:'RESPONSE',message:{text:reply}}),signal:AbortSignal.timeout(12000),redirect:'error'});
  if(!r.ok)return await finish('uncertain','provider_rejected');
  const receipt=await r.json();if(typeof receipt?.message_id!=='string'||!receipt.message_id)return await finish('uncertain','receipt_missing');
  return await finish('replied',decision.reason);
 }catch{return await finish(began?'uncertain':'review',began?'send_uncertain':'provider_unavailable');}
}
export async function messageStatus(db:SupabaseClient){
 const [c,m]=await Promise.all([db.from('ootd_message_control').select('provider,mode,revision,verified_at,last_inbound_at').order('provider'),db.from('ootd_message_inbox').select('provider,mid,received_at,body,kind,state,reason').neq('kind','echo').order('received_at',{ascending:false}).limit(30)]);
 if(c.error||m.error)throw Error('Pesan belum tersedia.');return {settings:c.data,messages:m.data};
}
