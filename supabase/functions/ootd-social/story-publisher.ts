import {storyBucket} from './story-source.ts';
import {persistAcknowledgedReceipt} from './receipt-reliability.ts';
import type {SupabaseClient} from 'npm:@supabase/supabase-js@2.89.0';
import {inspectMedia,PublishProblem} from './meta-publisher.ts';
import {transport} from './scheduled-publisher.ts';
type Credentials={token:string;appSecret:string};
import {prepareInstagramStory,prepareFacebookStory,confirmFacebookStory} from './story-adapter.ts';
export async function storyWorker(db:SupabaseClient,ticket:string,ig:string,graphRoot:string,verify:(c:Credentials)=>Promise<Credentials&{scopes:string[]}>,page?:string){
 const claim=await db.rpc('ootd_story_publish_claim',{run_ticket:ticket});if(claim.error||!claim.data)return false;
 const finish=async(outcome:string,metaId:string|null=null,reason:string|null=null)=>{const r=await db.rpc('ootd_story_publish_finish',{run_ticket:ticket,outcome,meta_id:metaId,reason});return !r.error&&r.data===true;};
 let sending=false;
 try{
  const q=claim.data;
  const kind=q.kind==='video'?'video':'photo';
  const facebook=q.platform==='facebook_feed'||q.platform==='facebook_reels'||q.platform==='facebook_text';
  if(q.platform&&!facebook&&!['instagram_feed','instagram_reels'].includes(q.platform))return await finish('failed',null,'story_platform_invalid');
  if(facebook&&!page)return await finish('failed',null,'story_platform_invalid');
  const bucket=storyBucket(q);
  if(!bucket)return await finish('failed',null,'story_asset_invalid');
  const saved=await db.rpc('ootd_social_read_secret');if(saved.error||!saved.data?.value)return await finish('retry',null,'story_connection_unavailable');
  const v=await verify(JSON.parse(saved.data.value));
  if(!(facebook?['pages_show_list','pages_manage_posts','pages_read_engagement']:['instagram_basic','instagram_content_publish']).every(s=>v.scopes.includes(s)))return await finish('failed',null,'story_permission_missing');
  const signed=await db.storage.from(bucket).createSignedUrl(q.asset_path,900);
  if(signed.error||!signed.data?.signedUrl)return await finish('retry',null,'story_asset_unavailable');
  const {mime,size}=await inspectMedia(signed.data.signedUrl);
  if(mime!==(kind==='video'?'video/mp4':'image/jpeg')||size>(kind==='video'?12:2)*1024*1024)return await finish('failed',null,'story_asset_invalid');
  const checkpoint=q.kind?{container:q.container_id??undefined,save:async(container:string)=>{
   const saved=await db.rpc('ootd_story_save_container',{run_ticket:ticket,provider_container:container});
   if(saved.error||saved.data!==true)throw new PublishProblem('story_checkpoint_failed',true);
  }}:undefined;
  const t=transport(graphRoot,v.token);
  const send=facebook&&page&&checkpoint?await prepareFacebookStory(t,page,signed.data.signedUrl,kind,checkpoint):await prepareInstagramStory(t,ig,signed.data.signedUrl,kind,checkpoint);
  const begin=await db.rpc('ootd_story_publish_begin',{run_ticket:ticket});if(begin.error||begin.data!==true)return await finish('retry',null,'story_begin_not_recorded');
  sending=true;
  const remote=await send();
  if(facebook&&page){
   const recorded=await persistAcknowledgedReceipt(
    async()=>{const r=await db.rpc('ootd_story_record_provider_receipt',{run_ticket:ticket,post_id:remote});return !r.error&&r.data===true;},
    async()=>{const r=await db.from('ootd_story_jobs').select('provider_post_id').eq('queue_id',q.id).eq('ticket',ticket).eq('provider_post_id',remote).maybeSingle();return !r.error&&r.data?.provider_post_id===remote;});
   if(!recorded)return await finish('uncertain',null,'story_receipt_not_recorded');
   if(!await confirmFacebookStory(t,page,remote))return await finish('uncertain',null,'story_receipt_pending');
  }
  const confirmed=await persistAcknowledgedReceipt(
   ()=>finish('published',remote),
   async()=>{const r=await db.from('ootd_story_jobs').select('state,remote_id').eq('queue_id',q.id).eq('ticket',ticket).eq('state','published').eq('remote_id',remote).maybeSingle();return !r.error&&r.data?.remote_id===remote;});
  if(confirmed)return true;
  return await finish('uncertain',null,'story_receipt_not_recorded');
 }catch(e){
  const reason=e instanceof PublishProblem&&/^[a-z0-9_]{1,80}$/.test(e.code)?e.code:'story_worker_error';
  return await finish(sending?'uncertain':reason==='story_container_rejected'?'failed':'retry',null,reason);
 }
}
