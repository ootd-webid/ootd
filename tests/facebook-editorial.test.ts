import test from 'node:test';import assert from 'node:assert/strict';
import {formatFacebookEditorial,facebookEditorialPrompt,parseFacebookEditorial,editorialFallback} from '../supabase/functions/ootd-caption/facebook-editorial';
import {makeCaption,prepareMeta,facebookNarrativeHashtags,facebookNarrativeCaption,type MetaTransport} from '../supabase/functions/ootd-social/meta-publisher';
const body='Padu padan sederhana bisa terlihat lebih menarik dengan satu warna dasar dan detail tekstur yang berbeda.';
test('Facebook branding is plain narrative and does not append an affiliate link',async()=>{
 const draft={editorial:true,platform:'facebook_text',content_kind:'text',caption:body,affiliate_url:'',comment_hashtags:[]};
 assert.equal(formatFacebookEditorial({caption:body}),body);
 assert.throws(()=>formatFacebookEditorial({caption:body+' https://example.com'}));
 assert.throws(()=>makeCaption({...draft,editorial:false}));
 assert.throws(()=>makeCaption({...draft,affiliate_url:'https://example.com'}));
 assert.match(facebookEditorialPrompt('education',[],'12:00'),/bukan iklan/);
 const calls:unknown[]=[];
 const transport:MetaTransport={get:async()=>({}),post:async(path,params)=>{calls.push({path,params});return {id:'123_456'};},upload:async()=>{},wait:async()=>{}};
 const prepared=await prepareMeta(transport,'123','456',draft,[]);
 assert.equal(calls.length,0);
 assert.deepEqual(await prepared.send(),{state:'published',id:'123_456'});
 assert.deepEqual(calls,[{path:'123/feed',params:{message:facebookNarrativeCaption(body)}}]);
});

test('editorial accepts safe JSON envelopes and plain prose, never malformed JSON',()=>{
 assert.equal(parseFacebookEditorial(JSON.stringify({caption:body})),body);
 assert.equal(parseFacebookEditorial(JSON.stringify({text:body})),body);
 assert.equal(parseFacebookEditorial(body),body);
 assert.throws(()=>parseFacebookEditorial('{"caption":'+body));
 assert.throws(()=>parseFacebookEditorial(JSON.stringify({caption:body+' #viral'})));
 assert.throws(()=>parseFacebookEditorial(JSON.stringify({other:body})));
});
test('offline templates are validated, distinct and skip recently used copy',()=>{
 for(const style of ['education','conversation','interaction','inspiration']){
  const seen:string[]=[];
  for(let i=0;i<6;i++){const next=editorialFallback(style,'2026-12-05T05:00:00Z',seen);assert.ok(next);assert.equal(formatFacebookEditorial({caption:next}),next);assert.ok(!seen.includes(next));seen.push(next);}
  assert.equal(editorialFallback(style,'2026-12-05T05:00:00Z',seen),null);
 }
 assert.equal(editorialFallback('invalid','2026-12-05T05:00:00Z',[]),null);
});

test('narrative tags are relevant, bounded and not affiliate advertising',()=>{const caption='Inspirasi busana muslim dan hijab untuk Lebaran, dengan warna senada.';const tags=facebookNarrativeHashtags(caption);assert.equal(tags.length,5);assert.equal(new Set(tags).size,tags.length);assert.ok(tags.includes('#HijabStyle'));assert.ok(tags.includes('#OOTDLebaran'));assert.ok(!tags.includes('#afiliasi'));assert.ok(facebookNarrativeCaption(caption).endsWith(tags.join(' ')));});

test('Instagram editorial publishes photo plus topical caption without affiliate link',async()=>{const calls:{path:string;params:Record<string,string>}[]=[];const transport:MetaTransport={get:async()=>({status_code:'FINISHED'}),post:async(path,params)=>{calls.push({path,params});return {id:'123'};},upload:async()=>{},wait:async()=>{}};const draft={editorial:true,platform:'instagram_feed',content_kind:'photo',caption:body,affiliate_url:'',comment_hashtags:[]};const p=await prepareMeta(transport,'123','456',draft,[{type:'photo',url:'https://example.com/art.jpg'}]);assert.match(calls[0].params.caption,/#OOTD/);assert.doesNotMatch(calls[0].params.caption,/#afiliasi/);assert.equal((await p.send()).state,'published');});

test('editorial fallback never repeats a caption outside the recent window',()=>{
 const history:string[]=[];
 for(let n=0;n<6;n++){const result=editorialFallback('education','2026-12-05T05:00:00Z',[],undefined,history);assert.ok(result);history.push(result);}
 assert.equal(new Set(history).size,6);
 assert.equal(editorialFallback('education','2026-12-05T05:00:00Z',[],undefined,history),null);
});
