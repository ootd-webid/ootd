import test from 'node:test';
import assert from 'node:assert/strict';
import {threadsLocalFallback} from '../supabase/functions/ootd-caption/threads-local-fallback';
import {commercialLocalCandidates,editorialOffset} from '../supabase/functions/ootd-caption/threads-local-variation';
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

test('bag captions use concrete category angles instead of one generic product topic',()=>{
 const base={style:'soft' as const,product:{name:'LAVIN JE Tas Selempang Cherie Douce',note:''},link:'https://example.com/tas',slot,plan:readContentPlan(null,true,'mofu')};
 const recent:string[]=[];const topics=new Set<string>();
 for(let i=0;i<3;i++){
  const result=threadsLocalFallback({...base,recent});assert.ok(result);
  assert.match(result.caption,/LAVIN JE Tas Selempang Cherie Douce/);
  assert.match(result.topic,/tas/i);topics.add(result.topic);recent.push(result.caption);
 }
 assert.equal(topics.size,3);
});
test('prefer unused sentence frames even when product names differ',()=>{
 const first=commercialLocalCandidates('tas','mofu','Tas A','slot-angle',[])[0];
 const next=commercialLocalCandidates('tas','mofu','Tas B','slot-angle',[{caption:first.caption+'\n\n#afiliasi\nhttps://example.com/a'}])[0];
 assert.notEqual(first.topic,next.topic);
 assert.match(next.caption,/Tas B/);
 assert.equal(commercialLocalCandidates('tas','tofu','Tas A','x',[]).length,0);
});
test('same plan and slot are deterministic, regular WIB slots do not collapse to one offset',()=>{
 const slots=['01:00','03:00','06:30','09:00','12:30'];
 const offsets=slots.map(s=>editorialOffset('2026-12-16T'+s+':00.000Z|pertimbangan',6));
 assert.ok(new Set(offsets).size>1);
 assert.equal(editorialOffset('same',6),editorialOffset('same',6));
});
test('category suggestions never assert material, capacity or comfort',()=>{
 for(const [name,topic] of [['Sepatu Model A','alas kaki'],['Pashmina Model B','hijab'],['Blouse Model C','atasan']]){
  const result=threadsLocalFallback({style:'direct',product:{name},slot,link:'https://example.com/p',plan:readContentPlan(null,true,'bofu'),recent:[]});
  assert.ok(result);assert.match(result.topic,new RegExp(topic,'i'));
  assert.ok(result.caption.includes(name));assert.doesNotMatch(result.caption,/ringan|nyaman|tahan air|kapasitas|katun|rayon/i);
 }
});

test('Threads fallback excludes all historical duplicates beyond recent examples',()=>{
 const context={style:'conversation' as const,product:null,link:'',slot,plan:readContentPlan(null,false,'tofu'),recent:[]};
 const history:string[]=[];
 for(let n=0;n<6;n++){const result=threadsLocalFallback({...context,history});assert.ok(result);history.push(result.caption);}
 assert.equal(new Set(history).size,6);assert.equal(threadsLocalFallback({...context,history}),null);
});
