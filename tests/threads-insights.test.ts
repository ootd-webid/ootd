import test from 'node:test';import assert from 'node:assert/strict';
import {parseThreadInsights} from '../supabase/functions/ootd-social/threads-insights';
import {eligibleInsightEvidence,matchedInsightEvidence} from '../supabase/functions/ootd-caption/threads-insights-evidence';
test('Threads insights distinguish zero from missing values and reject malformed results',()=>{
 assert.deepEqual(parseThreadInsights({data:[{name:'views',period:'lifetime',values:[{value:0}]},{name:'likes',period:'lifetime',values:[{value:2}]},{name:'reposts',period:'day',values:[{value:4}]}]}),{views:0,likes:2,replies:null,reposts:null,quotes:null,shares:null});
 assert.throws(()=>parseThreadInsights({data:[]}));
 assert.throws(()=>parseThreadInsights({data:[{name:'views',period:'lifetime',values:[{value:-1}]}]}));
});
test('AI evidence requires 5 age-matched samples and finite metrics',()=>{
 const g={dimension:'style',label:'education',samples:5,avg_views:100,avg_interactions:4,interactions_per_100_views:4};
 assert.deepEqual(eligibleInsightEvidence([g,{...g,samples:4},{...g,avg_views:Infinity}]),[g]);
});

test('editorial evidence only includes same style and current format with robust medians',()=>{
 const g={dimension:'style_format',label:'soft:photo',samples:8,avg_views:100,median_views:14,median_interactions:2,max_views:500,avg_interactions:3};
 const input=[g,{...g,label:'soft:text'},{...g,label:'direct:photo'},{...g,dimension:'style',label:'soft'}];
 assert.deepEqual(matchedInsightEvidence(input,'soft',true),[{dimension:'style_format',label:'soft:photo',samples:8,median_views:14,median_interactions:2}]);
 assert.deepEqual(matchedInsightEvidence(input,'soft',false),[]);
 assert.deepEqual(matchedInsightEvidence([g,g],'soft',true),[]);
 assert.deepEqual(matchedInsightEvidence([{...g,samples:4}],'soft',true),[]);
 assert.deepEqual(matchedInsightEvidence([{...g,median_views:NaN}],'soft',true),[]);
 assert.deepEqual(matchedInsightEvidence([{...g,median_interactions:-1}],'soft',true),[]);
 assert.deepEqual(matchedInsightEvidence([{...g,label:'interaction:text'}],'interaction',false),[{dimension:'style_format',label:'interaction:text',samples:8,median_views:14,median_interactions:2}]);
});
