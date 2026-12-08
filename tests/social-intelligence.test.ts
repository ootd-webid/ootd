import test from 'node:test';
import assert from 'node:assert/strict';
import {deliveryRate,eligibleEvidence,productCandidates,socialTrend,type SocialDay,type DeliveryRow,type Evidence} from '../lib/social-intelligence';
import type {AnalyticsProduct} from '../lib/studio-analytics';
test('delivery rate excludes pending and cancelled but includes uncertain',()=>{
 const d:DeliveryRow={platform:'facebook',published:8,failed:1,uncertain:1,cancelled:3,pending:4};
 assert.equal(deliveryRate(d),80);
 assert.equal(deliveryRate({...d,published:0,failed:0,uncertain:0}),null);
});
test('recommendations require mature comparable evidence and deterministic ranking',()=>{
 const e:Evidence={dimension:'hour',label:'09:00',samples:5,avg_views:20,avg_interactions:2,interactions_per_100_views:10};
 assert.deepEqual(eligibleEvidence([{...e,label:'08:00',samples:4,avg_views:99},e,{...e,label:'16:00',avg_views:30},{...e,label:'19:00',avg_views:null},{...e,dimension:'style'}],'hour').map(x=>x.label),['16:00','09:00']);
});
test('product experiments exclude inactive and low sample products',()=>{
 const p:AnalyticsProduct={id:'a',name:'A',slug:'a',category:'Fashion',marketplace:'shopee',status:'active',views:20,clicks:3};
 assert.deepEqual(productCandidates([p,{...p,id:'b',clicks:5},{...p,id:'c',views:19,clicks:9},{...p,id:'d',status:'deleted',clicks:10},{...p,id:'e',clicks:2}]).map(x=>x.id),['b','a']);
});

test('daily social trends preserve date ordering and isolate platform and metric',()=>{
 const a:SocialDay={channel:'facebook',day:'2026-12-08',published:2,failed:0,uncertain:0,views:14,clicks:3};
 const rows:SocialDay[]=[a,{...a,channel:'threads',published:5,views:4,clicks:0},{...a,day:'2026-12-07',published:0,views:0,clicks:0}];
 assert.deepEqual(socialTrend(rows,'published','all'),[{day:'2026-12-07',value:0},{day:'2026-12-08',value:7}]);
 assert.deepEqual(socialTrend(rows,'clicks','threads'),[{day:'2026-12-08',value:0}]);
 assert.deepEqual(socialTrend(rows,'views','all').map(x=>x.value),[0,18]);
});
