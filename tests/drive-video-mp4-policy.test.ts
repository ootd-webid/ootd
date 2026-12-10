import test from 'node:test';
import assert from 'node:assert/strict';
import {trustedArchiveWorkflow,archiveVideoKey,convertedQuality,mp4Signature,legacyStageFolder} from '../supabase/functions/ootd-drive-archive/video-mp4-policy';
const workflow='ootd-webid/ootd/.github/workflows/social-media.yml@refs/heads/main';
const claims={repository_id:'1474764182',repository:'ootd-webid/ootd',ref:'refs/heads/main',workflow_ref:workflow,event_name:'schedule'};
test('only trusted repository main workflow can normalize archives',()=>{
 assert.equal(trustedArchiveWorkflow(claims),true);
 for(const p of [{ref:'refs/heads/feature'},{repository_id:'other'},{workflow_ref:'other'},{event_name:'pull_request'},{job_workflow_ref:'other'}])assert.equal(trustedArchiveWorkflow({...claims,...p}),false);
});
test('only exact product video keys and recognized source quality are accepted',()=>{
 const id='00000000-0000-4000-8000-000000000001';
 assert.equal(archiveVideoKey('asset:'+id+':video:'+id),true);
 assert.equal(archiveVideoKey('asset:'+id+':photo:'+id),false);
 assert.equal(archiveVideoKey('asset:'+id+':video:../other'),false);
 assert.equal(convertedQuality('original'),'converted_original');
 assert.equal(convertedQuality('best_available'),'converted_best_available');
 assert.equal(convertedQuality('unverified'),null);
});
test('WebM cannot be uploaded as a renamed MP4',()=>{
 assert.equal(mp4Signature(Uint8Array.from([0x1a,0x45,0xdf,0xa3,...new Array(12).fill(0)])),false);
 assert.equal(mp4Signature(Uint8Array.from([0,0,0,24,102,116,121,112,105,115,111,109,0,0,0,0])),true);
});

test('legacy staging accepts only manual main workflow; regular scheduling cannot stage',()=>{
 assert.equal(trustedArchiveWorkflow(claims,true),false);
 assert.equal(trustedArchiveWorkflow({...claims,event_name:'push'},true),false);
 assert.equal(trustedArchiveWorkflow({...claims,event_name:'workflow_dispatch'},true),true);
 assert.equal(trustedArchiveWorkflow({...claims,event_name:'workflow_dispatch',ref:'refs/heads/feature'},true),false);
});
test('legacy stage paths bind asset and snapshot; traversal and malformed hashes are rejected',()=>{
 const product='00000000-0000-4000-8000-000000000001',asset='00000000-0000-4000-8000-000000000002',key='asset:'+product+':video:'+asset,hash='a'.repeat(64);
 assert.deepEqual(legacyStageFolder(key,hash),{prefix:'legacy-staging/'+product+'/'+asset+'.mp4',folder:'legacy-staging/'+product+'/'+asset+'.mp4/'+hash});
 for(const [k,h] of [[key,'../bad'],[key,'b'.repeat(63)],['asset:'+product+':video:../bad',hash]])assert.throws(()=>legacyStageFolder(k,h),/legacy_stage_invalid/);
});
