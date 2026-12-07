// Read-only interpretation. No guessed remote IDs and no public POST.
import {facebookReelState} from './meta-publisher.ts';
export type RecoveryResult={code:string;remote:string|null};
export function interpretRecovery(platform:string,checkpoint:string|null,response:unknown):RecoveryResult{
 const r=response&&typeof response==='object'&&!Array.isArray(response)?response as Record<string,unknown>:{};
 const result=(code:string,remote:string|null=null)=>({code,remote});
 if(!checkpoint||!/^[0-9]{1,100}$/.test(checkpoint))return result('manual_review');
 if(r.id!==checkpoint)return result('provider_unavailable');
 if(platform==='facebook_reels'){
  const status=facebookReelState(r);
  return status==='published'?result('provider_published',checkpoint):result(status==='failed'?'provider_failed':'provider_pending');
 }
 const status=platform==='threads'?r.status:r.status_code;
 switch(status){
  case 'PUBLISHED':return result('provider_published');
  case 'FINISHED':return result('container_finished');
  case 'IN_PROGRESS':return result('container_processing');
  case 'EXPIRED':return result('container_expired');
  case 'ERROR':return result('container_rejected');
  default:return result('provider_unavailable');
 }
}
