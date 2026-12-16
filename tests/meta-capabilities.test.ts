import test from 'node:test';
import assert from 'node:assert/strict';
import {probeStatus,probeMetaCapabilities,probeStoryCapabilities,probeInstagramProductTags} from '../supabase/functions/ootd-social/meta-capabilities';
test('provider result distinguishes real zero, no data, permission and rate errors',()=>{
 assert.equal(probeStatus(200,{summary:{total_count:0}},undefined,true),'available');
 assert.equal(probeStatus(200,{summary:{}},undefined,true),'no_data');
 assert.equal(probeStatus(200,{data:[{name:'reach',values:[{value:0}]}]},'reach'),'available');
 assert.equal(probeStatus(200,{data:[{name:'reach',total_value:{value:0}}]},'reach'),'available');
 assert.equal(probeStatus(200,{data:[{name:'other',values:[{value:1}]}]},'reach'),'no_data');
 assert.equal(probeStatus(200,{data:[]},'reach'),'no_data');
 assert.equal(probeStatus(400,{error:{code:200}}),'permission_denied');
 assert.equal(probeStatus(400,{error:{code:100}}),'request_rejected');
 assert.equal(probeStatus(400,{error:{code:80002}}),'rate_limited');
 assert.equal(probeStatus(503,{}),'unavailable');
});
test('scope gates, fixed paths, no raw payloads or account IDs leave probe',async()=>{
 const calls:string[]=[];
 const r=await probeMetaCapabilities(['pages_read_engagement'],'111','222',[{platform:'facebook_reels',remote_id:'333'},{platform:'facebook_text',remote_id:'bad/../../id'}],async(path,params)=>{calls.push(path);assert.deepEqual(params,{limit:'0',summary:'total_count'});return {status:200,payload:{summary:{total_count:0},data:[{private:'do not return'}]}};});
 assert.deepEqual(calls,['333/reactions']);assert.equal(r.rows.length,8);
 assert.equal(r.rows.find(x=>x.key==='fb_reel_reactions')?.state,'available');
 assert.equal(r.rows.find(x=>x.key==='fb_post_reactions')?.state,'no_sample');
 assert.equal(r.rows.find(x=>x.key==='ig_media_views')?.state,'scope_missing');
 assert.doesNotMatch(JSON.stringify(r),/do not return|333|remote_id/);
});
test('all probes are bounded and individual provider failure does not block other samples',async()=>{
 let active=0,peak=0,calls=0;
 const r=await probeMetaCapabilities(['pages_read_engagement','read_insights','pages_manage_engagement','instagram_basic','instagram_manage_insights'],'111','222',[{platform:'facebook_reels',remote_id:'333'},{platform:'facebook_feed',remote_id:'444'},{platform:'instagram_reels',remote_id:'555'}],async(path,params)=>{calls++;active++;peak=Math.max(peak,active);await Promise.resolve();active--;if(path==='333/reactions')throw Error('network');return {status:200,payload:params.metric?{data:[{name:params.metric,values:[{value:0}]}]}:{summary:{total_count:1}}};});
 assert.equal(calls,8);assert.ok(peak<=3);assert.equal(r.rows.filter(x=>x.state==='available').length,7);assert.equal(r.rows.find(x=>x.key==='fb_reel_reactions')?.state,'unavailable');
});


test('Story GET probe distinguishes empty accessible list, denied access and account type without exposing raw data',async()=>{
 const paths:string[]=[];
 const report=await probeStoryCapabilities(['pages_manage_posts','pages_read_engagement','pages_show_list','instagram_basic','instagram_content_publish','instagram_manage_comments'],'111','222',async(path,params)=>{
  paths.push(path);
  if(path==='111/stories'){assert.equal(params.limit,'1');return {status:200,payload:{data:[],paging:{next:'SECRET_URL'}}};}
  if(path==='222/stories')return {status:403,payload:{error:{code:200,error_subcode:123,message:'SECRET'}}};
  return {status:200,payload:{account_type:'BUSINESS'}};
 });
 assert.equal(report.facebook.state,'available');assert.equal(report.instagram.state,'permission_denied');assert.equal(report.instagram.code,200);
 assert.equal(report.instagram_account_type,'BUSINESS');assert.deepEqual(report.facebook_missing_scopes,[]);assert.equal(report.publish_verified,false);
 assert.equal(report.instagram_comment_scope,true);assert.equal(report.pin_comment,'not_documented');
 assert.deepEqual(paths.sort(),['111/stories','222','222/stories']);assert.doesNotMatch(JSON.stringify(report),/SECRET|111|222/);
});
test('unavailable Story GET and absent permissions are not publication verification',async()=>{
 const report=await probeStoryCapabilities([],'111','222',async()=>{throw Error('unavailable');});
 assert.equal(report.facebook.state,'unavailable');assert.equal(report.instagram_account_type,'UNKNOWN');assert.equal(report.facebook_missing_scopes.length,3);assert.equal(report.publish_verified,false);
});

test('Instagram product tagging reports missing scopes without an API request',async()=>{
 const r=await probeInstagramProductTags(['instagram_basic','instagram_content_publish'],'222',async()=>{throw Error('must not call');});
 assert.deepEqual(r.missing_scopes,['instagram_shopping_tag_products','catalog_management']);
 assert.equal(r.state,'scope_missing');assert.equal(r.publish_verified,false);assert.equal(r.shopee_affiliate_verified,false);
});
const shoppingScopes=['instagram_shopping_tag_products','catalog_management'];
test('Instagram Shopping access alone does not verify Shopee affiliate tagging',async()=>{
 const paths:string[]=[];
 const result=await probeInstagramProductTags(shoppingScopes,'222',async(path,params)=>{
  paths.push(path);
  if(path==='222'){assert.deepEqual(params,{fields:'shopping_product_tag_eligibility'});return {status:200,payload:{shopping_product_tag_eligibility:true,id:'222'}};}
  assert.deepEqual(params,{limit:'10'});
  return {status:200,payload:{data:[{catalog_id:'1234',catalog_name:'SECRET_CATALOG'}],paging:{next:'SECRET_URL'}}};
 });
 assert.deepEqual(paths,['222','222/available_catalogs']);
 assert.equal(result.state,'catalog_readable');assert.equal(result.shopee_affiliate_verified,false);assert.equal(result.publish_verified,false);
 assert.doesNotMatch(JSON.stringify(result),/SECRET|"1234"|"222"/);
});
test('Instagram product tagging supports both catalog response shapes and rejects invalid results',async()=>{
 const check=async(payload:unknown)=>probeInstagramProductTags(shoppingScopes,'222',async path=>path==='222'?{status:200,payload:{shopping_product_tag_eligibility:true}}:{status:200,payload});
 assert.equal((await check({available_catalogs:{data:[{catalog_id:1234}]}})).state,'catalog_readable');
 assert.equal((await check({data:[]})).state,'no_catalog');
 assert.equal((await check({data:[{catalog_id:'bad'}]})).state,'unavailable');
 assert.equal((await check({})).state,'unavailable');
});
test('Instagram product tagging handles denial, eligibility, rate limit, invalid identity and network failure without changing publish state',async()=>{
 const check=(status:number,payload:unknown)=>probeInstagramProductTags(shoppingScopes,'222',async()=>({status,payload}));
 assert.equal((await check(400,{error:{code:10,message:'SECRET'}})).state,'permission_denied');
 assert.equal((await check(200,{shopping_product_tag_eligibility:false})).state,'not_eligible');
 assert.equal((await check(429,{})).state,'rate_limited');
 assert.equal((await check(200,{})).state,'unavailable');
 assert.equal((await probeInstagramProductTags(shoppingScopes,'bad/id',async()=>{throw Error('must not call');})).state,'unavailable');
 assert.equal((await probeInstagramProductTags(shoppingScopes,'222',async()=>{throw Error('network');})).state,'unavailable');
});
