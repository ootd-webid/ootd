import test from 'node:test';
import assert from 'node:assert/strict';
import {threadsLocalFallback} from '../supabase/functions/ootd-caption/threads-local-fallback';
import {readContentPlan,respectsFunnel} from '../supabase/functions/ootd-caption/content-intelligence';
import {acceptableContent} from '../supabase/functions/ootd-caption/content-quality';
const slot='2026-12-16T01:00:00Z';
test('all noncommercial styles use local editorial copy without links or repeated history',()=>{
 for(const style of ['conversation','education','interaction'] as const){
  const context={style,product:null,link:'',slot,plan:readContentPlan(null,false,'tofu')};
  const first=threadsLocalFallback({...context,recent:[]});assert.ok(first);
  assert.doesNotMatch(first.caption,/https?:|#|afiliasi|komisi/i);
  const second=threadsLocalFallback({...context,recent:[first.caption]});assert.ok(second);
  assert.notEqual(second.caption,first.caption);
  assert.equal(acceptableContent(second.caption,[first.caption]),true);
 }
});
test('commercial fallback uses actual identity and existing disclosure/link contract',()=>{
 for(const style of ['soft','direct'] as const){
  const plan=readContentPlan(null,true,style==='direct'?'bofu':'mofu');
  const context={style,plan,slot,product:{name:'Blouse Rayon Zia',note:'Rayon'},recent:[],link:'https://example.com/p'};
  const result=threadsLocalFallback(context);assert.ok(result);
  assert.match(result.caption,/Blouse Rayon Zia/);
  assert.ok(result.caption.endsWith('\n\n#afiliasi\nhttps://example.com/p'));
  assert.equal(respectsFunnel(result.caption,plan,true),true);
  assert.equal(threadsLocalFallback({...context,link:''}),null);
  assert.equal(threadsLocalFallback({...context,product:null}),null);
 }
});
test('reject commercial boilerplate, invalid stage, invalid slot, unexpected editorial link and exhausted bank',()=>{
 const base={style:'conversation' as const,product:null,link:'',slot,plan:readContentPlan(null,false,'tofu')};
 assert.equal(threadsLocalFallback({...base,recent:[],link:'https://example.com'}),null);
 assert.equal(threadsLocalFallback({...base,recent:[],slot:'invalid'}),null);
 assert.equal(threadsLocalFallback({...base,recent:[],plan:readContentPlan(null,true,'bofu')}),null);
 const recent:string[]=[];
 for(let i=0;i<6;i++){const r=threadsLocalFallback({...base,recent});assert.ok(r);recent.push(r.caption);}
 assert.equal(threadsLocalFallback({...base,recent}),null);
 assert.equal(threadsLocalFallback({style:'direct',slot,plan:readContentPlan(null,true,'bofu'),product:{name:'Komisi sponsor iklan'},link:'https://example.com/p',recent:[]}),null);
});
