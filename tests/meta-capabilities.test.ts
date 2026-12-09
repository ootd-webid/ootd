import test from 'node:test';
import assert from 'node:assert/strict';
import {probeStatus,probeMetaCapabilities,probeStoryCapabilities} from '../supabase/functions/ootd-social/meta-capabilities';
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
