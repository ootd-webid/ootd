import test from 'node:test';import assert from 'node:assert/strict';
import {interpretRecovery} from '../supabase/functions/ootd-social/publication-recovery';
test('reconciliation never guesses a provider post ID',()=>{
 assert.deepEqual(interpretRecovery('threads','42',{id:'42',status:'FINISHED'}),{code:'container_finished',remote:null});
 assert.deepEqual(interpretRecovery('threads','42',{id:'42',status:'PUBLISHED'}),{code:'provider_published',remote:null});
 assert.deepEqual(interpretRecovery('instagram_reels','42',{id:'42',status_code:'PUBLISHED'}),{code:'provider_published',remote:null});
 assert.equal(interpretRecovery('threads','42',{id:'43',status:'PUBLISHED'}).code,'provider_unavailable');
 assert.equal(interpretRecovery('threads',null,{}).code,'manual_review');
});
test('only exact Facebook receipt and confirmed published state can close reconciliation',()=>{
 const status={publishing_phase:{status:'complete',publish_status:'published'}};
 assert.deepEqual(interpretRecovery('facebook_reels','42',{id:'42',status}),{code:'provider_published',remote:'42'});
 assert.equal(interpretRecovery('facebook_reels','42',{id:'43',status}).remote,null);
 assert.equal(interpretRecovery('facebook_reels','42',{id:'42',status:{}}).remote,null);
});
