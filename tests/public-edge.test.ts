import {test} from 'node:test';
import assert from 'node:assert/strict';
import {handler,validDestination,type Backend} from '../supabase/functions/ootd-public/handler';
const id='11111111-1111-4111-8111-111111111111',product='22222222-2222-4222-8222-222222222222';
const base='https://example.invalid/functions/v1/ootd-public/';
const calls:string[]=[];
const backend:Backend={async photo(i){return {product_id:product,url:product+'/'+i+'-1080.webp'};},async cover(){return false;},async product(){return {affiliate_url:'https://shopee.co.id/item',marketplace:'shopee'};},async sign(p){calls.push(p);return 'https://example.invalid/signed';}};
const fn=handler('public',backend);
const get=(path:string,headers:Record<string,string>={apikey:'public'})=>fn(new Request(base+path,{headers}));
test('edge rejects missing key, foreign origins and methods before signing',async()=>{assert.equal((await get('foto/'+id,{})).status,401);assert.equal((await get('foto/'+id,{apikey:'public',origin:'https://evil.invalid'})).status,403);assert.equal((await fn(new Request(base+'foto/'+id,{method:'POST'}))).status,405);assert.equal((await get('foto/invalid')).status,404);});
test('edge signs only exact visible photo path, with small size option',async()=>{calls.length=0;const r=await get('foto/'+id+'?size=small');assert.equal(r.status,200);assert.deepEqual(calls,[product+'/'+id+'-360.webp']);assert.equal((await get('sampul/'+id)).status,404);const bad=handler('public',{...backend,async photo(){return {product_id:product,url:'private/other.webp'};}});assert.equal((await bad(new Request(base+'foto/'+id,{headers:{apikey:'public'}}))).status,404);assert.equal(calls.length,1);});
test('edge resolves approved HTTPS affiliate destinations only',async()=>{assert.equal((await get('go/item')).status,200);for(const url of ['http://shopee.co.id/item','https://shopee.co.id.evil.invalid/item','https://user@shopee.co.id/item','https://shopee.co.id:8080/item'])assert.equal(validDestination(url,'shopee'),false);assert.equal(validDestination('https://shopee.co.id/item','tokopedia'),false);});
test('edge preflight only serves intended origin',async()=>{const r=await fn(new Request(base+'foto/'+id,{method:'OPTIONS',headers:{origin:'https://ootd.web.id'}}));assert.equal(r.status,204);assert.equal(r.headers.get('access-control-allow-origin'),'https://ootd.web.id');});

test('SEO endpoint exposes only public metadata with bounded pagination and validates inputs',async()=>{
 const seo=handler('public',{...backend,async seo(offset,slug){assert.equal(offset,0);return [{slug:slug??'public-item',name:'Produk',note:'Deskripsi',product_images:[]}];}});
 const read=(path:string)=>seo(new Request(base+path,{headers:{apikey:'public'}}));
 assert.deepEqual(await (await read('seo/sitemap?offset=0')).json(),[{slug:'public-item',product_images:[]}]);
 assert.equal((await read('seo/sitemap?offset=1')).status,400);
 assert.equal((await read('seo/product?slug=../private')).status,400);
 assert.deepEqual(await (await read('seo/product?slug=public-item')).json(),[{slug:'public-item',name:'Produk',note:'Deskripsi',product_images:[]}]);
});

test('traffic endpoint accepts only bounded anonymous aggregate events from the storefront',async()=>{
 const recorded:unknown[]=[];
 const f=handler('public',{...backend,async traffic(kind,slug,source){recorded.push({kind,slug,source});return true;}});
 const post=(body:unknown,extra:Record<string,string>={})=>f(new Request(base+'metrics/event',{method:'POST',headers:{apikey:'public',origin:'https://ootd.web.id','content-type':'application/json','user-agent':'Mozilla/5.0',...extra},body:JSON.stringify(body)}));
 assert.equal((await post({kind:'view',slug:null,source:'direct'})).status,204);
 assert.equal((await post({kind:'click',slug:'gamis',source:'instagram'})).status,204);
 assert.equal((await post({kind:'click',slug:null,source:'direct'})).status,400);
 assert.equal((await post({kind:'view',slug:'../secret',source:'direct'})).status,400);
 assert.equal((await post({kind:'view',slug:null,source:'x'.repeat(600)})).status,400);
 assert.equal((await post({kind:'view',slug:null,source:'direct',visitor:'forbidden'})).status,400);
 assert.equal((await post({kind:'view',slug:null,source:'direct'},{origin:'https://evil.invalid'})).status,403);
 assert.equal((await post({kind:'view',slug:null,source:'direct'},{dnt:'1'})).status,204);
 assert.equal((await post({kind:'view',slug:null,source:'direct'},{'sec-gpc':'1'})).status,204);
 assert.equal((await post({kind:'view',slug:null,source:'direct'},{'user-agent':'Googlebot'})).status,204);
 assert.deepEqual(recorded,[{kind:'view',slug:null,source:'direct'},{kind:'click',slug:'gamis',source:'instagram'}]);
});

test('Journal endpoint bounds pagination and returns only selected public fields',async()=>{const row={id,slug:'panduan-hijab',title:'Panduan',excerpt:'Ringkasan',topic:'Panduan',product_ids:[],published_at:'2026-12-05T00:00:00Z',updated_at:'2026-12-05T00:00:00Z',body:'Isi',private_note:'private'};const f=handler('public',{...backend,async journal(){return [row];},async journalProducts(){return [];}});const read=(path:string)=>f(new Request(base+path,{headers:{apikey:'public'}}));const list=await (await read('journal/list?offset=0')).json();assert.equal(list[0].body,undefined);assert.equal(list[0].private_note,undefined);assert.equal((await read('journal/list?offset=1')).status,400);assert.equal((await read('journal/article?slug=../private')).status,400);assert.equal((await read('journal/article?slug=panduan-hijab')).status,200);assert.deepEqual(await (await read('journal/sitemap?offset=0')).json(),[{slug:'panduan-hijab',published_at:row.published_at,updated_at:row.updated_at}]);assert.equal((await read('journal/products?ids=bad')).status,400);});

test('Journal audio signing requires a valid exact published revision',async()=>{
 const f=handler('public',{...backend,async journalAudio(slug,revision){return slug==='panduan-hijab'&&revision===3?'https://example.invalid/signed-audio':null;}});
 const read=(path:string)=>f(new Request(base+path,{headers:{apikey:'public'}}));
 assert.equal((await read('journal/audio?slug=panduan-hijab&revision=3')).status,200);
 assert.equal((await read('journal/audio?slug=panduan-hijab&revision=2')).status,404);
 assert.equal((await read('journal/audio?slug=private-draft&revision=3')).status,404);
 for(const query of ['slug=panduan-hijab','slug=../private&revision=3','slug=panduan-hijab&revision=-1','slug=panduan-hijab&revision=3&revision=4'])assert.equal((await read('journal/audio?'+query)).status,400);
});

test('Journal metrics accept bounded anonymous events and respect privacy',async()=>{
 const recorded:unknown[]=[];
 const f=handler('public',{...backend,async journalMetric(event){recorded.push(event);return true;}});
 const post=(body:unknown,extra:Record<string,string>={})=>f(new Request(base+'metrics/journal',{method:'POST',headers:{apikey:'public',origin:'https://ootd.web.id','content-type':'application/json','user-agent':'Mozilla/5.0',...extra},body:JSON.stringify(body)}));
 const e={kind:'audio_start',slug:'panduan-hijab',source:'direct'};
 assert.equal((await post(e)).status,204);
 assert.equal((await post({...e,kind:'product_click',product:'gamis'})).status,204);
 assert.equal((await post({...e,kind:'lcp',value:2500})).status,204);
 assert.equal((await post({...e,kind:'product_click'})).status,400);
 assert.equal((await post({...e,kind:'lcp',value:-1})).status,400);
 assert.equal((await post({...e,visitor:'private'})).status,400);
 assert.equal((await post(e,{'sec-gpc':'1'})).status,204);
 assert.equal((await post(e,{origin:'https://evil.invalid'})).status,403);
 assert.equal(recorded.length,3);
});

 test('multi marketplace destinations are explicit, allowlisted and backward compatible',async()=>{
 const primary='https://s.shopee.co.id/abc';
 const f=handler('public',{...backend,async product(){return {affiliate_url:primary,marketplace:'shopee',marketplace_links:{tokopedia:'https://tokopedia.link/abc',lazada:'https://s.lazada.co.id/abc',tiktok_shop:'https://evil.invalid/x'}};}});
 const read=(path:string)=>f(new Request(base+path,{headers:{apikey:'public'}}));
 assert.deepEqual(await (await read('go/item')).json(),{url:primary});
 assert.deepEqual(await (await read('go/item?marketplace=tokopedia')).json(),{url:'https://tokopedia.link/abc'});
 assert.deepEqual(await (await read('go/item?marketplace=lazada')).json(),{url:'https://s.lazada.co.id/abc'});
 assert.equal((await read('go/item?marketplace=tiktok_shop')).status,404);
 assert.equal((await read('go/item?marketplace=evil')).status,400);
 assert.equal((await read('go/item?marketplace=shopee&marketplace=lazada')).status,400);
 assert.equal((await get('go/item?marketplace=lazada')).status,404);
});

test('Journal fallback exposes public category IDs without leaking arbitrary fields',async()=>{
 const category='cccccccc-cccc-cccc-cccc-cccccccccccc';
 const p={id,slug:'hijab',name:'Hijab',price:10000,status:'active',category_id:category,product_images:[],private_note:'hidden'};
 const f=handler('public',{...backend,async journalProducts(){return [p,{...p,category_id:'not-a-uuid'}];}});
 const r=await f(new Request(base+'journal/products?ids='+id,{headers:{apikey:'public'}}));assert.equal(r.status,200);
 const rows=await r.json();assert.equal(rows[0].category_id,category);assert.equal(rows[0].private_note,undefined);assert.equal(rows[1].category_id,undefined);
});
