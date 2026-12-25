import {test} from 'node:test';
import assert from 'node:assert/strict';
import {auditDays,summarizeJobs} from '../scripts/actions-budget';
const job=(id:number,start:string|null,end:string|null,extra:Partial<Parameters<typeof summarizeJobs>[0][number]>={})=>({id,status:'completed',conclusion:'success',started_at:start,completed_at:end,runner_name:'GitHub Actions 123',labels:['ubuntu-24.04'],...extra});
test('round each standard Linux runner job, count failures and deduplicate repeated IDs',()=>{
 const first=job(1,'2026-12-15T00:00:00Z','2026-12-15T00:00:01Z');
 assert.deepEqual(summarizeJobs([first,first,job(2,'2026-12-15T00:00:00Z','2026-12-15T00:01:01Z',{conclusion:'failure'})]),{minutes:3,count:2,skipped:0,incomplete:0,otherRunner:0});
});
test('do not silently certify incomplete data or nonstandard runners',()=>{
 assert.deepEqual(summarizeJobs([job(1,null,null,{status:'in_progress',conclusion:null}),job(2,null,null,{conclusion:'skipped',runner_name:null}),job(3,null,null),job(4,'2026-12-15T00:00:00Z','2026-12-15T00:00:01Z',{labels:['windows-latest']}),job(5,null,null,{runner_name:null,conclusion:'cancelled'})]),{minutes:0,count:0,skipped:2,incomplete:2,otherRunner:1});
});
test('audit month uses UTC calendar days and handles leap years',()=>{
 assert.equal(auditDays('2024-02',new Date('2024-03-01T00:00:00Z')).length,29);
 assert.deepEqual(auditDays('2026-12',new Date('2026-12-02T05:00:00Z')),['2026-12-01','2026-12-02']);
 assert.throws(()=>auditDays('2026-13'));
 assert.throws(()=>auditDays('2027-01',new Date('2026-12-02T05:00:00Z')));
});
