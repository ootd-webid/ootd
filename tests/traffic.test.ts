import {test} from 'node:test';import assert from 'node:assert/strict';import {normalizeTrafficSource,trafficDisabled,trafficAdvice} from '../lib/traffic';
test('attribution uses only allowlisted coarse sources, not raw links',()=>{
 assert.equal(normalizeTrafficSource('ig',''),'instagram');assert.equal(normalizeTrafficSource('https://evil.invalid',''),'other');assert.equal(normalizeTrafficSource(null,'https://m.facebook.com/post?id=private'),'facebook');assert.equal(normalizeTrafficSource(null,'https://facebook.com.evil.invalid'),'other');assert.equal(normalizeTrafficSource(null,''),'direct');
});
test('browser privacy signals take precedence',()=>{assert.equal(trafficDisabled('1',false,null),true);assert.equal(trafficDisabled(null,true,null),true);assert.equal(trafficDisabled(null,false,'1'),true);assert.equal(trafficDisabled(null,false,null),false);});
test('recommendation requires real samples and is not based on impossible ratios',()=>{assert.equal(trafficAdvice([{name:'a',views:2,clicks:2}]),null);assert.equal(trafficAdvice([{name:'a',views:50,clicks:51}]),null);assert.equal(trafficAdvice([{name:'a',views:100,clicks:10},{name:'b',views:50,clicks:10}])?.name,'b');});
