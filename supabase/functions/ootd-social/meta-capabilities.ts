// Fixed, bounded, read-only capabilities for the connected OOTD assets.
type GraphRead=(path:string,params:Record<string,string>)=>Promise<{status:number;payload:unknown}>;
type Receipt={platform:string;remote_id:string|null};
type State='available'|'scope_missing'|'no_sample'|'no_data'|'permission_denied'|'rate_limited'|'request_rejected'|'unavailable';
type Probe={key:string;scopes:string[];id:string|undefined;edge:string;metric?:string;params:Record<string,string>;summary?:boolean};
const obj=(x:unknown):Record<string,unknown>=>x&&typeof x==='object'&&!Array.isArray(x)?x as Record<string,unknown>:{};
const validId=(id:unknown):id is string=>typeof id==='string'&&/^[0-9_]{1,100}$/.test(id);
function metricValue(v:unknown):boolean{
 if(typeof v==='number')return Number.isFinite(v)&&v>=0;
 return !!v&&typeof v==='object'&&Object.values(v).some(x=>typeof x==='number'&&Number.isFinite(x)&&x>=0);
}
export function probeStatus(status:number,payload:unknown,metric?:string,summary=false):State{
 const data=obj(payload),error=obj(data.error),code=error.code;
 if(status===429||[4,17,32,613,80001,80002].includes(Number(code)))return 'rate_limited';
 if([10,190,200,102].includes(Number(code))||status===401||status===403)return 'permission_denied';
 if(status===400||Object.keys(error).length)return 'request_rejected';
 if(status<200||status>=300)return 'unavailable';
 if(summary)return metricValue(obj(data.summary).total_count)?'available':'no_data';
 if(!Array.isArray(data.data))return 'no_data';
 const found=data.data.map(obj).find(x=>x.name===metric);
 if(!found)return 'no_data';
 const values=Array.isArray(found.values)?found.values.map(x=>obj(x).value):[];
 return [...values,obj(found.total_value).value].some(metricValue)?'available':'no_data';
}
export async function probeMetaCapabilities(scopes:readonly string[],page:string,ig:string,receipts:readonly Receipt[],read:GraphRead){
 const find=(p:string)=>receipts.find(r=>r.platform===p&&validId(r.remote_id))?.remote_id??undefined;
 const reel=find('facebook_reels'),post=find('facebook_text')??find('facebook_feed'),igMedia=find('instagram_reels')??find('instagram_feed');
 const fb=['pages_read_engagement','read_insights'],video=['pages_manage_engagement','read_insights'],inst=['instagram_basic','instagram_manage_insights'];
 const probes:Probe[]=[
  {key:'fb_post_reactions',scopes:['pages_read_engagement'],id:post,edge:'reactions',params:{limit:'0',summary:'total_count'},summary:true},
  {key:'fb_reel_reactions',scopes:['pages_read_engagement'],id:reel,edge:'reactions',params:{limit:'0',summary:'total_count'},summary:true},
  {key:'fb_page_views',scopes:fb,id:page,edge:'insights',metric:'page_media_view',params:{metric:'page_media_view',period:'day'}},
  {key:'fb_reel_likes_insight',scopes:video,id:reel,edge:'video_insights',metric:'post_video_likes_by_reaction_type',params:{metric:'post_video_likes_by_reaction_type'}},
  {key:'fb_reel_retention',scopes:video,id:reel,edge:'video_insights',metric:'post_video_retention_graph',params:{metric:'post_video_retention_graph'}},
  {key:'ig_account_reach',scopes:inst,id:ig,edge:'insights',metric:'reach',params:{metric:'reach',period:'day'}},
  {key:'ig_media_reach',scopes:inst,id:igMedia,edge:'insights',metric:'reach',params:{metric:'reach'}},
  {key:'ig_media_views',scopes:inst,id:igMedia,edge:'insights',metric:'views',params:{metric:'views'}},
 ];
 const rows:{key:string;state:State;missing_scopes:string[]}[]=[];
 // Do not retry or paginate; never send identifiers or raw provider payloads to the UI.
 for(let i=0;i<probes.length;i+=3)rows.push(...await Promise.all(probes.slice(i,i+3).map(async(p)=>{
  const missing_scopes=p.scopes.filter(x=>!scopes.includes(x));
  if(missing_scopes.length)return {key:p.key,state:'scope_missing' as const,missing_scopes};
  if(!validId(p.id))return {key:p.key,state:'no_sample' as const,missing_scopes};
  try{const r=await read(p.id+'/'+p.edge,p.params);return {key:p.key,state:probeStatus(r.status,r.payload,p.metric,p.summary),missing_scopes};}
  catch{return {key:p.key,state:'unavailable' as const,missing_scopes};}
 })));
 return {as_of:new Date().toISOString(),rows};
}


// Fixed GET-only observations. Scope/read access is not proof of publish permission.
export async function probeStoryCapabilities(scopes:readonly string[],page:string,ig:string,read:GraphRead){
 const requiredFb=['pages_show_list','pages_manage_posts','pages_read_engagement'];
 const requiredIg=['instagram_basic','instagram_content_publish'];
 const missingFb=requiredFb.filter(s=>!scopes.includes(s)),missingIg=requiredIg.filter(s=>!scopes.includes(s));
 const numeric=(v:unknown)=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0?v:null;
 const list=async(id:string,fields:string)=>{
  if(!validId(id))return {state:'unavailable',http:null,code:null,subcode:null};
  try{
   const r=await read(id+'/stories',{fields,limit:'1'}),payload=obj(r.payload),err=obj(payload.error);
   const state=r.status>=200&&r.status<300&&!Object.keys(err).length&&Array.isArray(payload.data)?'available':probeStatus(r.status,r.payload);
   return {state,http:r.status,code:numeric(err.code),subcode:numeric(err.error_subcode)};
  }catch{return {state:'unavailable',http:null,code:null,subcode:null};}
 };
 const account=async()=>{
  try{const r=await read(ig,{fields:'account_type'});const type=obj(r.payload).account_type;
   return r.status===200&&['BUSINESS','MEDIA_CREATOR','PERSONAL','CREATOR'].includes(String(type))?String(type):'UNKNOWN';
  }catch{return 'UNKNOWN';}
 };
 const [facebook,instagram,instagram_account_type]=await Promise.all([list(page,'post_id,media_id,status'),list(ig,'id'),account()]);
 return {facebook,instagram,instagram_account_type,facebook_missing_scopes:missingFb,instagram_missing_scopes:missingIg,
  facebook_comment_scope:scopes.includes('pages_manage_engagement'),instagram_comment_scope:scopes.includes('instagram_manage_comments'),
  pin_comment:'not_documented',publish_verified:false};
}

/** Instagram Shopping availability is NOT proof of Shopee creator affiliate tagging.
 * Only GETs, no catalog IDs, names, tokens, paging URLs or provider text in the report.
 */
export async function probeInstagramProductTags(scopes:readonly string[],ig:string,read:GraphRead){
 const missing_scopes=['instagram_shopping_tag_products','catalog_management'].filter(scope=>!scopes.includes(scope));
 type TagState='scope_missing'|'not_eligible'|'no_catalog'|'catalog_readable'|'permission_denied'|'rate_limited'|'request_rejected'|'unavailable';
 const report=(state:TagState)=>({state,missing_scopes,as_of:new Date().toISOString(),shopee_affiliate_verified:false as const,publish_verified:false as const});
 if(missing_scopes.length)return report('scope_missing');
 if(!validId(ig))return report('unavailable');
 const unavailable=(r:{status:number;payload:unknown}):TagState|null=>{
  const payload=obj(r.payload);
  if(r.status>=200&&r.status<300&&!Object.keys(obj(payload.error)).length)return null;
  const state=probeStatus(r.status,r.payload);
  return ['permission_denied','rate_limited','request_rejected'].includes(state)?state as TagState:'unavailable';
 };
 try{
  const eligibility=await read(ig,{fields:'shopping_product_tag_eligibility'});
  const first=unavailable(eligibility);if(first)return report(first);
  const eligible=obj(eligibility.payload).shopping_product_tag_eligibility;
  if(eligible===false)return report('not_eligible');
  if(eligible!==true)return report('unavailable');
  const catalogs=await read(ig+'/available_catalogs',{limit:'10'});
  const second=unavailable(catalogs);if(second)return report(second);
  const payload=obj(catalogs.payload),data=payload.data??obj(payload.available_catalogs).data;
  if(!Array.isArray(data))return report('unavailable');
  return report(data.some(row=>/^\d{1,100}$/.test(String(obj(row).catalog_id??'')))?'catalog_readable':data.length?'unavailable':'no_catalog');
 }catch{return report('unavailable');}
}
