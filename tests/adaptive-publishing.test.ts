import test from 'node:test';
import assert from 'node:assert/strict';
import {compareHours,adaptiveProposals,hasOccupiedSlot,type HourGroup} from '../lib/adaptive-publishing';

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

import type {Calendar} from '../supabase/functions/ootd-social/calendar';
test('adaptive proposals preserve existing queue slots including deleted and cross-format rows',()=>{
 const calendar:Calendar={weekly:Object.fromEntries(Array.from({length:7},(_,i)=>[String(i+1),i===4?[{time:'12:30',channel:'instagram',kind:'reels',photo_count:0,product_id:null}]:[]])),dates:{},cooldown:1};
 const evidence={groups:[sample(5,12,3,10),sample(5,14,4,14)],meta_fresh:true,threads_fresh:false};
 const day='2026-12-11',today='2026-12-09';
 assert.equal(adaptiveProposals(calendar,day,today,evidence).length,1);
 const source={slot:day+'T12:30:00+07:00',platform:'instagram_feed'};
 const destination={slot:day+'T14:30:00+07:00',platform:'instagram_reels'};
 assert.equal(adaptiveProposals(calendar,day,today,evidence,[source]).length,0);
 assert.equal(adaptiveProposals(calendar,day,today,evidence,[destination]).length,0);
 assert.equal(adaptiveProposals(calendar,day,today,evidence,[{...source,platform:'facebook_feed'}]).length,1);
 assert.equal(hasOccupiedSlot([{slot:'invalid',platform:'instagram_feed'}],day,'instagram',['12:30']),false);
});
