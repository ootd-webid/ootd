import type {SupabaseClient} from 'npm:@supabase/supabase-js@2.89.0';
import {commentDecision,commentIdentity,commentScopes} from './comment-policy.ts';
type Transport=(path:string,params:Record<string,string>,method?:'GET'|'POST')=>Promise<any>;
type Verified={call:Transport;scopes:string[];ownId:string;ownUsername:string};
type Authorize=(provider:string,connectionRevision:number)=>Promise<Verified>;
const id=(v:unknown):v is string=>typeof v==='string'&&/^[0-9_]{1,100}$/.test(v);
export async function commentWorker(db:SupabaseClient,ticket:string,authorize:Authorize){
 const claim=await db.rpc('ootd_comment_claim',{p_ticket:ticket});if(claim.error||!claim.data)return false;
 const j=claim.data;let code='provider_unavailable';const deadline=Date.now()+60000;
 const finish=async()=>{const r=await db.rpc('ootd_comment_check_finish',{p_ticket:ticket,p_expected:j.revision,p_connection:j.connection_revision,p_code:code});return !r.error&&r.data===true;};
 try{
  const required=commentScopes[j.provider];if(!required||!Number.isSafeInteger(j.connection_revision))return await finish();
  const t=await authorize(j.provider,j.connection_revision);
  if(!required.read.every(x=>t.scopes.includes(x))){code='permission_missing';return await finish();}
  const writable=required.write.every(x=>t.scopes.includes(x));
  if(!Array.isArray(j.posts)||j.posts.length>3||!j.posts.every(id))return await finish();
  if(!j.posts.length){code='no_recent_posts';return await finish();}
  let complete=true;
  for(const post of j.posts){
   if(Date.now()>deadline){complete=false;break;}
   const provider=j.provider,facebook=provider==='facebook',thread=provider==='threads';
   const edge=thread?'replies':'comments';
   const fields=facebook?'id,message,from,created_time,can_comment,comment_count':thread?'id,text,username,timestamp,has_replies,is_reply_owned_by_me':'id,text,from,username,timestamp';
   const response=await t.call(post+'/'+edge,{fields,limit:'25'});
   if(!Array.isArray(response?.data)||response.data.length>25)throw Error('comments_response_invalid');
   // Bounded page only; later comments remain visible on the provider.
   for(const raw of response.data){
    if(Date.now()>deadline){complete=false;break;}
    if(!raw||typeof raw!=='object'||Array.isArray(raw))continue;
    const c=commentIdentity(provider,raw,t.ownId,t.ownUsername);if(!c||typeof c.text!=='string'||Date.parse(c.created)<Date.parse(j.enabled_since)||Date.parse(c.created)<Date.now()-48*3600000)continue;
    const existing=await db.from('ootd_comment_receipts').select('comment_id').eq('provider',provider).eq('comment_id',c.id).maybeSingle();if(existing.error)throw Error('comment_lookup_failed');if(existing.data)continue;
    const d=commentDecision(c.text,c.id);let canSend=false;let reason:string=d.reason;
    if(d.reason==='positive'&&j.mode==='auto'&&writable&&d.proposal){
     // Fail closed on unknown reply count; do not duplicate a manual response.
     if(facebook){if(raw.comment_count===0)canSend=true;else if(Number.isInteger(raw.comment_count)&&raw.comment_count>0)reason='existing_reply';}
     else if(thread){if(raw.has_replies===false)canSend=true;else if(raw.has_replies===true)reason='existing_reply';}
     else{
      const replies=await t.call(c.id+'/replies',{fields:'id',limit:'1'});
      if(Array.isArray(replies?.data)&&replies.data.length===0&&!replies.paging?.next)canSend=true;
      else if(Array.isArray(replies?.data)&&replies.data.length>0)reason='existing_reply';
     }
    }
    const record=await db.rpc('ootd_comment_record',{p_ticket:ticket,p_expected:j.revision,p_connection:j.connection_revision,p_post:post,p_comment:c.id,p_created:c.created,p_reason:reason,p_excerpt:d.excerpt,p_proposal:d.proposal,p_send:canSend});
    if(record.error)throw Error('comment_record_failed');
    if(record.data!=='sending'||!canSend||!d.proposal)continue;
    let remote:string|null=null;
    try{
     if(thread){
      const created=await t.call(t.ownId+'/threads',{media_type:'TEXT',text:d.proposal,reply_to_id:c.id},'POST');
      if(id(created?.id)&&/^\d+$/.test(created.id)){
       const sent=await t.call(t.ownId+'/threads_publish',{creation_id:created.id},'POST');if(id(sent?.id))remote=sent.id;
      }
     }else{
      const sent=await t.call(c.id+'/'+(facebook?'comments':'replies'),{message:d.proposal},'POST');if(id(sent?.id))remote=sent.id;
     }
    }catch{/* Ambiguous public response: never retry. */}
    const done=await db.rpc('ootd_comment_finish',{p_ticket:ticket,p_comment:c.id,p_remote:remote});if(done.error||done.data!==true)throw Error('comment_receipt_failed');
   }
  }
  code=complete?(writable?'ready':'permission_missing'):'provider_unavailable';
 }catch{/* Only bounded diagnostics. Never log comment text, URLs or tokens. */}
 return await finish();
}
export async function commentStatus(db:SupabaseClient){
 const [settings,receipts]=await Promise.all([
  db.from('ootd_comment_control').select('provider,mode,revision,checked_at,check_code').order('provider'),
  db.from('ootd_comment_receipts').select('provider,comment_id,post_id,state,reason,excerpt,proposal,created_at').order('created_at',{ascending:false}).limit(30)
 ]);
 if(settings.error||receipts.error)throw Error('Komentar belum tersedia.');
 return {settings:settings.data,receipts:receipts.data};
}
