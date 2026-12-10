import test from 'node:test';
import assert from 'node:assert/strict';
import {compareHours,type HourGroup} from '../lib/adaptive-publishing';

const sample=(weekday:number,hour:number,samples:number,mean_interactions:number):HourGroup=>
 ({channel:'instagram',content_kind:'reels',weekday,hour,samples,mean_interactions});

test('compares Friday with Friday and preserves the configured minute',()=>{
 const groups=[sample(5,12,3,10),sample(5,14,4,14),sample(6,18,10,40)];
 assert.equal(compareHours(groups,'instagram','reels','2026-12-11','12:30')?.time,'14:30');
 assert.equal(compareHours(groups,'instagram','reels','2026-12-12','12:30'),null);
});

test('small, tied, or weak samples do not change the schedule',()=>{
 const base=sample(5,12,3,10);
 for(const candidates of [[sample(5,14,2,20)],[sample(5,14,4,12),sample(5,16,3,12)],[sample(5,14,4,11)]]){
  assert.equal(compareHours([base,...candidates],'instagram','reels','2026-12-11','12:30'),null);
 }
});
