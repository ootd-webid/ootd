import test from 'node:test';import assert from 'node:assert/strict';
import {descriptionResearchPayload,parseDescriptionResearch,generateExpandedDescription,readDescriptionGeminiKeys,descriptionGeminiKey,affiliateResearchSecret} from '../supabase/functions/ootd-caption/description-expansion';
const link='https://shopee.co.id/product/123/456';
const base={name:'Gamis Rayon Twill Motif Malaman',note:'Gamis rayon twill dengan motif malaman.',link};
const safe='Gamis berbahan rayon twill dengan motif malaman sebagai fokus desain. Untuk paduan warna, kerudung polos dapat dipilih agar pola kain menjadi pusat perhatian.';
const bad='Gamis katun, panjang 140 cm.';
const response=(url=link,status='URL_RETRIEVAL_STATUS_SUCCESS',title='Gamis Rayon Twill Motif Malaman')=>({candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify({same_product:true,title,seller_facts:['Gamis rayon twill motif malaman','Bukaan ritsleting di depan'],description:safe})}]},urlContextMetadata:{urlMetadata:[{retrievedUrl:url,urlRetrievalStatus:status}]}}]});
const noop={resolve:async(v:string)=>v,research:async()=>null,write:async()=>null};
test('research uses URL Context only and skips blocked, wrong identity or unrelated seller title',()=>{
 const p=descriptionResearchPayload(base,link);
 assert.deepEqual(p.tools,[{url_context:{}}]);
 assert.match(p.contents[0].parts[0].text,/seller_facts/);
 assert.equal(parseDescriptionResearch(response('https://shopee.co.id/product/123/999'),link,base.name),null);
 assert.equal(parseDescriptionResearch(response(link,'URL_RETRIEVAL_STATUS_ERROR'),link,base.name),null);
 assert.equal(parseDescriptionResearch(response(link,'URL_RETRIEVAL_STATUS_SUCCESS','Tas Kulit Wanita'),link,base.name),null);
 assert.ok(parseDescriptionResearch(response(),link,base.name)?.facts.includes('ritsleting'));
 assert.equal(parseDescriptionResearch(response(), 'https://s.shopee.co.id/abc',base.name),null);
});
test('verified research produces expansion without a second provider call',async()=>{
 const result=await generateExpandedDescription({...base,link:link+'?tracking=discard'},{...noop,research:async address=>{assert.equal(address,link);return parseDescriptionResearch(response(),link,base.name);},write:async()=>{throw Error('must not write');}});
 assert.equal(result.source,'gemini');assert.equal(result.link_status,'retrieved');assert.equal(result.expanded,true);assert.equal(result.description,safe);
});
test('blocked page does not produce seller facts; Groq may expand actual local facts',async()=>{
 const r=await generateExpandedDescription(base,{...noop,write:async(_,facts)=>{assert.equal(facts,'');return {candidate:safe,source:'groq'};}});
 assert.equal(r.source,'groq');assert.equal(r.link_status,'unavailable');assert.equal(r.expanded,true);
});
test('unresolved short link and unrelated marketplace never send a URL to Gemini',async()=>{
 let count=0;
 for(const address of ['https://s.shopee.co.id/abc','https://tokopedia.com/shop/item']){
  const r=await generateExpandedDescription({...base,link:address},{...noop,research:async()=>{count++;return null;}});
  assert.equal(r.link_status,'unavailable');
 }
 assert.equal(count,0);
});
test('invalid, unchanged and shorter suggestions do not overwrite original facts',async()=>{
 for(const candidate of [bad,base.note,'Gamis.']){
  const r=await generateExpandedDescription(base,{...noop,write:async()=>({candidate,source:'groq'})});
  assert.equal(r.expanded,false);assert.equal(r.description,base.note);
 }
});
test('fallback provider runs when the first candidate is rejected, not when it succeeds',async()=>{
 const r=await generateExpandedDescription({...base,link:''},{...noop,write:async()=>({candidate:bad,source:'groq'}),fallbackWrite:async()=>({candidate:safe,source:'gemini'})});
 assert.equal(r.source,'gemini');assert.equal(r.expanded,true);assert.equal(r.link_status,'not_requested');
});
test('long original remains intact, additional paragraph cannot repeat old content or invent unsupported claim',async()=>{
 const original='Gamis rayon twill motif malaman. Tanpa saku. Panjang 120 cm. '+('Terdapat motif malaman pada bagian rok dengan rangkaian pola yang menyusuri bagian depan. ').repeat(3);
 const r=await generateExpandedDescription({...base,note:original},{...noop,write:async()=>({candidate:'Untuk paduan warna, kerudung polos dapat dipilih agar pola kain menjadi pusat perhatian.',source:'groq'})});
 assert.match(r.description,/Tanpa saku/);assert.match(r.description,/Panjang 120 cm/);assert.equal(r.expanded,true);
 const copy=await generateExpandedDescription({...base,note:original},{...noop,write:async()=>({candidate:'Terdapat motif malaman pada bagian rok dengan rangkaian pola yang menyusuri bagian depan.',source:'groq'})});
 assert.equal(copy.expanded,false);
});
test('description fallback keeps original when both providers fail and avoids near-limit network calls',async()=>{
 const short=await generateExpandedDescription(base,noop);assert.equal(short.expanded,false);assert.equal(short.source,'local');
 const long='Gamis rayon '+('motif '.repeat(500)).slice(0,2940);
 let requests=0;const res=await generateExpandedDescription({...base,note:long},{resolve:async v=>{requests++;return v;},research:async()=>{requests++;return null;},write:async()=>{requests++;return null;}});
 assert.equal(requests,0);assert.equal(res.expanded,false);
});

test('dedicated AdminHub research secret cannot be used for text-only, search or unrelated tools',()=>{
 const values:Record<string,string>={'API GEMINI FREE ADMINHUB':'research-placeholder','GEMINI_API_KEY':'text-placeholder'};
 const keys=readDescriptionGeminiKeys(name=>values[name],['GEMINI_API_KEY']);
 assert.equal(affiliateResearchSecret,'API GEMINI FREE ADMINHUB');
 assert.deepEqual(keys,{research:'research-placeholder',text:'text-placeholder'});
 assert.equal(descriptionGeminiKey(keys,'research',{tools:[{url_context:{}}]}),'research-placeholder');
 assert.equal(descriptionGeminiKey(keys,'text',{}),'text-placeholder');
 assert.equal(descriptionGeminiKey(keys,'research',{}),'');
 assert.equal(descriptionGeminiKey(keys,'text',{tools:[{url_context:{}}]}),'');
 assert.equal(descriptionGeminiKey(keys,'research',{tools:[{google_search:{}}]}),'');
 assert.equal(descriptionGeminiKey(keys,'research',{tools:[{url_context:{},google_search:{}}]}),'');
 assert.equal(descriptionGeminiKey(keys,'research',{tools:[{url_context:{}},{google_search:{}}]}),'');
});
test('missing research secret never falls back to an old key; identical secret cannot be used for writing',()=>{
 const noResearch=readDescriptionGeminiKeys(name=>name==='GEMINI_API_KEY'?'text-placeholder':undefined,['GEMINI_API_KEY']);
 assert.equal(descriptionGeminiKey(noResearch,'research',{tools:[{url_context:{}}]}),'');
 const duplicated=readDescriptionGeminiKeys(()=> 'same-placeholder',['GEMINI_API_KEY',affiliateResearchSecret]);
 assert.equal(duplicated.text,'');
 assert.equal(descriptionGeminiKey(duplicated,'research',{tools:[{url_context:{}}]}),'same-placeholder');
});

test('editor expands unsaved text without a name, URL resolution or research',async()=>{
 let external=0;
 const output=await generateExpandedDescription({...base,name:''},{
  resolve:async url=>{external++;return url;},research:async()=>{external++;return null;},
  write:async input=>input.note===base.note&&!input.link?{candidate:safe,source:'groq'}:null
 },true);
 assert.equal(external,0);assert.equal(output.source,'groq');assert.equal(output.expanded,true);
});
test('editor preserves the input if providers drop numbers or invent measurements',async()=>{
 const note='Gamis rayon panjang 130 cm tanpa saku.';
 const output=await generateExpandedDescription({...base,note},{
  resolve:async url=>url,research:async()=>null,
  write:async()=>({candidate:safe,source:'groq'}),
  fallbackWrite:async()=>({candidate:'Gamis rayon panjang 140 cm tanpa saku dengan motif malaman.',source:'gemini'})
 },true);
 assert.equal(output.expanded,false);assert.equal(output.description,note);
});
