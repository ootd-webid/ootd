import test from 'node:test';
import assert from 'node:assert/strict';
import {trustedWorkflow} from '../supabase/functions/ootd-social-media/identity';
const workflow='ootd-webid/ootd/.github/workflows/social-media.yml@refs/heads/main';
const good={repository_id:'1474764182',repository:'ootd-webid/ootd',ref:'refs/heads/main',workflow_ref:workflow,job_workflow_ref:workflow,event_name:'schedule'};
test('only the specific production repository and workflow may convert media',()=>{
 assert.equal(trustedWorkflow(good),true);
 assert.equal(trustedWorkflow({...good,event_name:'workflow_dispatch'}),true);
 for(const extra of [{repository_id:'1'},{repository:'other/ootd'},{ref:'refs/heads/feature'},{workflow_ref:'other'},{job_workflow_ref:'other'},{event_name:'pull_request'},{event_name:'pull_request_target'}])assert.equal(trustedWorkflow({...good,...extra}),false);
});
