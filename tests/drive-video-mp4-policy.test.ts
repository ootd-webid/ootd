import test from 'node:test';
import assert from 'node:assert/strict';
import {trustedArchiveWorkflow,archiveVideoKey,convertedQuality,mp4Signature,legacyStageFolder,validatedArchiveAliases,resolvedArchiveKey,aliasArchiveIsOriginal,legacyStageHashes,legacyReplacementId} from '../supabase/functions/ootd-drive-archive/video-mp4-policy';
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

test('versioned web video resolves to original archive; photo and unmapped assets remain unchanged',()=>{
 const product='00000000-0000-4000-8000-000000000001',old='00000000-0000-4000-8000-000000000002',next='00000000-0000-4000-8000-000000000003';
 const aliases=validatedArchiveAliases({[next]:old});
 assert.equal(resolvedArchiveKey(product,{kind:'video',asset_id:next},aliases),'asset:'+product+':video:'+old);
 assert.equal(resolvedArchiveKey(product,{kind:'photo',asset_id:next},aliases),'asset:'+product+':photo:'+next);
 assert.equal(resolvedArchiveKey(product,{kind:'video',asset_id:old},validatedArchiveAliases({})),'asset:'+product+':video:'+old);
});
test('malformed aliases, duplicate originals and chains fail closed',()=>{
 const a='00000000-0000-4000-8000-000000000001',b='00000000-0000-4000-8000-000000000002',c='00000000-0000-4000-8000-000000000003';
 for(const value of [null,[],{[a]:a},{[a]:b,[c]:b},{[a]:b,[b]:c},{[a]:'../file'},{bad:b}])assert.throws(()=>validatedArchiveAliases(value),/legacy_alias_/);
});
test('alias cannot use a best-available, foreign or unverified archive ledger row',()=>{
 const p='00000000-0000-4000-8000-000000000001',a='00000000-0000-4000-8000-000000000002',id='00000000-0000-4000-8000-000000000003';
 const row={product_id:p,archive_key:'asset:'+p+':video:'+a,quality:'original',source_bucket:'ootd-media-masters',source_path:p+'/'+a+'-video-master',source_object_id:id,mime:'video/mp4',verified_at:'2026-12-10T00:00:00Z',sha256:'a'.repeat(64),bytes:100,drive_id:'fixture'};
 assert.equal(aliasArchiveIsOriginal(row,p,a),true);
 for(const change of [{quality:'best_available'},{product_id:a},{source_path:p+'/'+id+'-video-master'},{verified_at:null},{sha256:'bad'},{mime:'video/webm'},{bytes:0},{drive_id:''}])assert.equal(aliasArchiveIsOriginal({...row,...change},p,a),false);
});

test('promotion requires exactly one backup and one candidate checksum receipt',()=>{
 const b='a'.repeat(64),c='b'.repeat(64);
 const good=[{name:'rollback-'+b+'.mp4'},{name:'candidate-'+c+'.mp4'}];
 assert.deepEqual(legacyStageHashes(good),{backup:b,candidate:c});
 for(const rows of [[],[good[0]],[...good,good[0]],[good[0],{name:'candidate-../file.mp4'}],[good[0],good[0]]])assert.throws(()=>legacyStageHashes(rows),/legacy_stage_receipt_invalid/);
});
test('replacement ID is canonical and stable across ambiguous retries',()=>{
 const digest='0123456789abcdef'.repeat(4);
 assert.equal(legacyReplacementId(digest),'01234567-89ab-4def-8123-456789abcdef');
 assert.notEqual(legacyReplacementId(digest),legacyReplacementId('f'.repeat(64)));
 assert.throws(()=>legacyReplacementId('../file'),/legacy_stage_invalid/);
});
