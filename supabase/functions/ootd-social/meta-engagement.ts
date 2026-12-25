// Read-only, bounded native engagement counters; missing fields stay null, never fabricated zero.
type ReadGraph=(path:string,params:Record<string,string>)=>Promise<unknown>;
export type EngagementReceipt={queue_id:string;platform:string;slot:string;published_at:string|null;remote_id:string|null};
function obj(v:unknown):Record<string,unknown>{return v&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:{};}
export function count(v:unknown):number|null{return typeof v==='number'&&Number.isSafeInteger(v)&&v>=0?v:null;}
export function summaryCount(v:unknown){return count(obj(obj(v).summary).total_count);}
export async function readEngagement(r:EngagementReceipt,scopes:readonly string[],get:ReadGraph){
 const result={queue_id:r.queue_id,platform:r.platform,slot:r.slot,published_at:r.published_at,observed_at:new Date().toISOString(),reactions:null as number|null,comments:null as number|null,state:'unavailable'};
 if(!r.remote_id||!/^[0-9_]{1,100}$/.test(r.remote_id))return result;
 const id=r.remote_id;
 if(['instagram_feed','instagram_reels'].includes(r.platform)){
  if(!scopes.includes('instagram_basic'))return {...result,state:'permission_missing'};
  try{const v=obj(await get(id,{fields:'id,like_count,comments_count'}));if(String(v.id)!==id)return result;result.reactions=count(v.like_count);result.comments=count(v.comments_count);}catch{/* unsupported/hidden metrics remain null */}
 }else if(['facebook_text','facebook_feed','facebook_reels'].includes(r.platform)){
  if(!scopes.includes('pages_read_engagement'))return {...result,state:'permission_missing'};
  const values=await Promise.allSettled([get(id+'/reactions',{limit:'0',summary:'total_count'}),scopes.includes('pages_read_user_content')?get(id+'/comments',{limit:'0',summary:'true'}):Promise.resolve(null)]);
  if(values[0].status==='fulfilled')result.reactions=summaryCount(values[0].value);
  if(values[1].status==='fulfilled')result.comments=summaryCount(values[1].value);
 }else return result;
 result.state=result.reactions!==null&&result.comments!==null?'measured':result.reactions!==null||result.comments!==null?'partial':'unavailable';
 return result;
}
