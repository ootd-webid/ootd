import test from 'node:test';import assert from 'node:assert/strict';
import {parseThreadInsights} from '../supabase/functions/ootd-social/threads-insights';
import {eligibleInsightEvidence} from '../supabase/functions/ootd-caption/threads-insights-evidence';
test('Threads insights distinguish zero from missing values and reject malformed results',()=>{
 assert.deepEqual(parseThreadInsights({data:[{name:'views',period:'lifetime',values:[{value:0}]},{name:'likes',period:'lifetime',values:[{value:2}]},{name:'reposts',period:'day',values:[{value:4}]}]}),{views:0,likes:2,replies:null,reposts:null,quotes:null,shares:null});
 assert.throws(()=>parseThreadInsights({data:[]}));
 assert.throws(()=>parseThreadInsights({data:[{name:'views',period:'lifetime',values:[{value:-1}]}]}));
});
test('AI evidence requires 5 age-matched samples and finite metrics',()=>{
 const g={dimension:'style',label:'education',samples:5,avg_views:100,avg_interactions:4,interactions_per_100_views:4};
 assert.deepEqual(eligibleInsightEvidence([g,{...g,samples:4},{...g,avg_views:Infinity}]),[g]);
});
