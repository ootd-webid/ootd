import test from 'node:test';
import assert from 'node:assert/strict';
import {deliveryRate,eligibleEvidence,productCandidates,productOpportunities,dailyContentBrief,socialTrend,metaExperiments,deliveryAlerts,type MetaEvidenceGroup,type SocialReport,type SocialDay,type DeliveryRow,type Evidence} from '../lib/social-intelligence';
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

test('Meta experiments hold platform and format or hour fixed; reject sparse and tied comparisons',()=>{
 const g:MetaEvidenceGroup={channel:'facebook',content_kind:'reels',hour:9,samples:5,mean_interactions:8};
 const rows=[g,{...g,hour:18,mean_interactions:3},{...g,content_kind:'photo',mean_interactions:2},{...g,hour:10,samples:4,mean_interactions:100},{...g,channel:'instagram',hour:18,mean_interactions:100}];
 const results=metaExperiments(rows);
 assert.equal(results.length,2);
 assert.equal(results.find(x=>x.dimension==='hour')?.best.hour,9);
 assert.equal(results.find(x=>x.dimension==='format')?.best.content_kind,'reels');
 assert.deepEqual(metaExperiments([g,{...g,hour:18}]),[]);
 assert.deepEqual(metaExperiments([g,{...g,hour:18,mean_interactions:1},g]),[]);
 assert.deepEqual(metaExperiments([g,{...g,hour:18,mean_interactions:NaN}]),[]);
});
test('delivery alerts require full consecutive weeks and exclude partial today',()=>{
 const daily:SocialDay[]=Array.from({length:15},(_,i)=>({channel:'facebook',day:'2026-12-'+String(i+1).padStart(2,'0'),published:i<7?1:0,failed:i>=7?1:0,uncertain:0,views:0,clicks:0}));
 const r:SocialReport={as_of:'2026-12-15T08:00:00Z',start_on:'2026-12-01',end_on:'2026-12-15',delivery:[],formats:[],referrals:[],threads_evidence:[],overview:{native:[],daily,sync:{meta:null,threads:null}}};
 assert.deepEqual(deliveryAlerts(r),[{channel:'facebook',previous:100,recent:0,previousCount:7,recentCount:7}]);
 assert.deepEqual(deliveryAlerts({...r,start_on:'2026-12-02'}),[]);
 assert.deepEqual(deliveryAlerts({...r,overview:{...r.overview!,daily:daily.slice(1)}}),[]);
 assert.deepEqual(deliveryAlerts({...r,overview:{...r.overview!,daily:daily.map(x=>({...x,published:1,failed:0}))}}),[]);
 assert.deepEqual(deliveryAlerts({...r,overview:{...r.overview!,daily:daily.map((x,i)=>i<3?{...x,published:0}:x)}}),[]);
});

test('product opportunities separate demand experiments and catalog review without treating clicks as sales',()=>{
 const p:AnalyticsProduct={id:'a',name:'A',slug:'a',category:'Fashion',marketplace:'shopee',status:'active',views:20,clicks:3};
 const rows=productOpportunities([p,{...p,id:'b',views:50,clicks:0},{...p,id:'c',views:49,clicks:2},{...p,id:'d',views:100,clicks:2},{...p,id:'e',views:100,clicks:0,status:'deleted'},{...p,id:'f',views:0,clicks:30},{...p,id:'g',views:100,clicks:-1}]);
 assert.deepEqual(rows.map(r=>[r.product.id,r.action,r.clicksPer100Views]),[['a','test',15],['d','review',2],['b','review',0]]);
});

test('daily briefing prioritizes uncertain delivery and fresh comparable evidence, keeps product actions separate',()=>{
 const as_of='2026-12-15T08:00:00Z',checked_at='2026-12-15T07:00:00Z';
 const e:Evidence={dimension:'style',label:'education',samples:5,avg_views:20,avg_interactions:2,interactions_per_100_views:10};
 const r:SocialReport={as_of,start_on:'2026-12-01',end_on:'2026-12-15',delivery:[{platform:'facebook',published:4,failed:0,uncertain:1,cancelled:0,pending:0}],formats:[],referrals:[],threads_evidence:[e,{...e,label:'conversation',avg_views:10}],overview:{native:(['facebook','instagram','threads'] as const).map(channel=>({channel,eligible:10,observed:8,comparable:channel==='instagram'?1:6,last_observed:checked_at,metrics:[]})),daily:[],sync:{meta:{state:'partial',checked_at},threads:{state:'ready',checked_at}}}};
 const p:AnalyticsProduct={id:'a',name:'A',slug:'a',category:'Fashion',marketplace:'shopee',status:'active',views:20,clicks:3};
 const b=dailyContentBrief(r,[p,{...p,id:'b',views:50,clicks:1}]);
 assert.deepEqual(b.channels.map(x=>x.action),['reconcile','collect','experiment']);
 assert.equal(b.channels[2].evidence?.best.label,'education');
 assert.equal(b.productTest?.id,'a');assert.equal(b.productReview?.id,'b');
 assert.equal(dailyContentBrief({...r,threads_evidence:[e,{...e,label:'conversation'}]},[]).channels[2].action,'review_history');
 assert.equal(dailyContentBrief({...r,overview:{...r.overview!,sync:{...r.overview!.sync,threads:{state:'ready',checked_at:'2026-12-13T07:00:00Z'}}}},[]).channels[2].action,'collect');
 assert.equal(dailyContentBrief({...r,overview:undefined},[]).channels[2].action,'collect');
 assert.equal(dailyContentBrief({...r,threads_evidence:[e,{...e,label:'conversation',samples:4,avg_views:10}]},[]).channels[2].action,'review_history');
});
test('daily briefing puts measured delivery deterioration before a content experiment',()=>{
 const daily:SocialDay[]=Array.from({length:14},(_,i)=>({channel:'threads',day:'2026-12-'+String(i+1).padStart(2,'0'),published:i<7?1:0,failed:i>=7?1:0,uncertain:0,views:0,clicks:0}));
 const r:SocialReport={as_of:'2026-12-15T08:00:00Z',start_on:'2026-12-01',end_on:'2026-12-15',delivery:[],formats:[],referrals:[],threads_evidence:[],overview:{native:[],daily,sync:{meta:null,threads:null}}};
 assert.equal(dailyContentBrief(r,[]).channels[2].action,'delivery');
});

import {adaptiveProposals,type AdaptiveHistory} from '../lib/adaptive-publishing';
import type {Calendar,Slot} from '../supabase/functions/ootd-social/calendar';
test('adaptive preview requires matched baseline, fresh evidence and safe single-date calendar',()=>{
 const day='2026-12-15',date='2026-12-17',at='2026-12-15T07:00:00Z';
 const slot:Slot={channel:'facebook',kind:'reels',time:'09:30',photo_count:0,product_id:null};
 const cal:Calendar={weekly:Object.fromEntries(Array.from({length:7},(_,i)=>[String(i+1),[slot]])),dates:{},cooldown:3};
 const r:SocialReport={as_of:at,start_on:'2026-11-16',end_on:day,delivery:[],formats:[],referrals:[],threads_evidence:[],overview:{native:[{channel:'facebook',eligible:12,observed:12,comparable:12,last_observed:at,metrics:[]}],daily:[],sync:{meta:{state:'ready',checked_at:at},threads:null}}};
 const g:MetaEvidenceGroup={channel:'facebook',content_kind:'reels',hour:9,samples:5,mean_interactions:5};
 const h:AdaptiveHistory={as_of:at,sync:{state:'ready',finished_at:at},groups:[g,{...g,hour:18,mean_interactions:8}]};
 const result=adaptiveProposals(cal,date,day,r,h);
 assert.equal(result.length,1);
 assert.equal(result[0].after.time,'18:30');
 assert.deepEqual(result[0].calendar.weekly,cal.weekly);
 assert.deepEqual(cal.dates,{});
 assert.equal(result[0].calendar.dates[date][0].time,'18:30');
 assert.deepEqual(adaptiveProposals(cal,'2026-12-16',day,r,h),[]);
 assert.deepEqual(adaptiveProposals(cal,date,day,r,{...h,groups:[g,{...g,hour:18,samples:4,mean_interactions:8}]}),[]);
 assert.deepEqual(adaptiveProposals(cal,date,day,r,{...h,groups:[g,{...g,hour:18,mean_interactions:5.5}]}),[]);
 assert.deepEqual(adaptiveProposals(cal,date,day,r,{...h,groups:[g,{...g,hour:18,mean_interactions:8},{...g,hour:19,mean_interactions:8}]}),[]);
 assert.deepEqual(adaptiveProposals(cal,date,day,r,{...h,sync:{state:'ready',finished_at:'2026-12-13T07:00:00Z'}}),[]);
 assert.deepEqual(adaptiveProposals({...cal,dates:{[date]:[slot,{...slot,time:'18:30',kind:'photo'}]}},date,day,r,h),[]);
 assert.deepEqual(adaptiveProposals(cal,date,day,{...r,delivery:[{platform:'facebook',published:5,failed:0,uncertain:1,cancelled:0,pending:0}]},h),[]);
 assert.deepEqual(adaptiveProposals({...cal,dates:{[date]:[{...slot,channel:'both'}]}},date,day,r,h),[]);
});
