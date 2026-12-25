import {test} from 'node:test';
import assert from 'node:assert/strict';
import {businessPriorities,categoryOpportunities,capacitySignal} from '../lib/business-priorities';
import type {AnalyticsReport,AnalyticsProduct} from '../lib/studio-analytics';
const p=(id:string,views:number,clicks:number,patch:Partial<AnalyticsProduct>={}):AnalyticsProduct=>({id,name:id,slug:id,category:'Hijab',marketplace:'shopee',status:'active',views,clicks,...patch});
const report=(products:AnalyticsProduct[],source:string|null=null)=>({products,source} as AnalyticsReport);
test('priorities use comparable category evidence, flag low-click pages and label small samples separately',()=>{
 const items=[p('winner',50,12),p('peer-a',60,3),p('peer-b',60,4),p('review',80,1),p('explore',12,3),p('sold',100,30,{status:'soldout'})];
 const actions=businessPriorities(report(items));
 assert.equal(actions.find(a=>a.product.id==='winner')?.kind,'promote');
 assert.equal(actions.find(a=>a.product.id==='review')?.kind,'review');
 assert.equal(actions.find(a=>a.product.id==='explore')?.kind,'explore');
 assert.equal(actions.some(a=>a.product.id==='sold'),false);
 assert.equal(businessPriorities(report([items[0]])).length,0);
 assert.equal(businessPriorities(report([p('x',-2,5),p('y',50,-1)])).length,0);
});
test('category opportunities exclude inactive products and do not infer organic traffic',()=>{
 const items=[p('a',50,6),p('b',100,10,{status:'deleted'}),p('c',20,1,{category:'Tas'})];
 assert.deepEqual(categoryOpportunities(report(items)),[{name:'Hijab',views:50,clicks:6,rate:12,organic:false}]);
 assert.equal(categoryOpportunities(report(items,'google'))[0].organic,true);
});
test('capacity guidance distinguishes reference thresholds from invalid measurements',()=>{
 assert.equal(capacitySignal(649999999,650000000,750000000)?.level,'normal');
 assert.equal(capacitySignal(650000000,650000000,750000000)?.level,'watch');
 assert.equal(capacitySignal(750000000,650000000,750000000)?.level,'limit');
 assert.equal(capacitySignal(-1,650000000,750000000),null);
 assert.equal(capacitySignal(1,2,2),null);
});
