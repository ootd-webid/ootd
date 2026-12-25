import {mergeVariants,measurements} from '../lib/research-tools.ts';
import {catalogSizes} from '../lib/catalog-sizes.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import {canonicalShopeeURL,resolveShopeeDescriptionLink} from '../supabase/functions/ootd-caption/market-web.ts';
import {sameMarketplaceURL} from '../supabase/functions/ootd-caption/product-seo.ts';
import {selectOriginals,parseURLFacts,parsePhotoFacts,metadataFacts,researchResult,urlFactPayload,photoFactPayload} from '../supabase/functions/ootd-caption/product-research.ts';
const url='https://shopee.co.id/product/89980753/29781247738',app='https://shopee.co.id/opaanlp/89980753/29781247738?tracking=1',short='https://s.shopee.co.id/5AusQtT6wP',name='Afada Hijab Aghna Abaya';
const title={kind:'title',value:name,quote:name},material={kind:'material',value:'Rayon',quote:'Bahan Rayon'};
const response=(data:unknown,retrieved=url,status='URL_RETRIEVAL_STATUS_SUCCESS')=>({candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify(data)}]},urlContextMetadata:{urlMetadata:[{retrievedUrl:retrieved,urlRetrievalStatus:status}]}}]});
test('opaanlp redirect resolves exact identity and rejects untrusted hosts',async()=>{
 assert.equal(canonicalShopeeURL(app),url);assert.equal(await resolveShopeeDescriptionLink(short,async()=>new Response(null,{status:302,headers:{location:app}})),url);
 assert.equal(await resolveShopeeDescriptionLink(app,async()=>{throw Error('no request needed');}),url);
 assert.equal(canonicalShopeeURL('https://evil.invalid/opaanlp/89980753/29781247738'),null);
 assert.equal(sameMarketplaceURL(app,url),true);
 assert.equal(await resolveShopeeDescriptionLink(short,async()=>new Response(null,{status:302,headers:{location:'https://evil.invalid/opaanlp/89980753/29781247738'}})),short);
});
test('URL context must match exact URL, successful retrieval and quoted product heading',()=>{
 assert.deepEqual(urlFactPayload(url,name).tools,[{url_context:{}}]);
 const data={same_product:true,title:name,facts:[title,material,{kind:'color',value:'Merah',quote:'Warna Biru'}]};
 assert.equal(parseURLFacts(response(data),url,name).length,2);
 assert.equal(parseURLFacts(response(data,url,'URL_RETRIEVAL_STATUS_ERROR'),url,name).length,0);
 assert.equal(parseURLFacts(response(data,url+'9'),url,name).length,0);
 assert.equal(parseURLFacts(response({...data,title:'Produk Lain'}),url,name).length,0);
 assert.equal(parseURLFacts(response({...data,facts:[material]}),url,name).length,0);
});
test('photo OCR only accepts visible quoted values, valid photo indexes and allowed fields',()=>{
 const result=parsePhotoFacts(response({facts:[{kind:'measurement',value:'M LD 100 cm',quote:'M LD 100 cm',photo:1},{kind:'size',value:'M',quote:'Ukuran M',photo:2},{kind:'price',value:'Rp100.000',quote:'Rp100.000',photo:1},{kind:'color',value:'Biru',quote:'Warna Merah',photo:1},{kind:'size',value:'XL',quote:'XL',photo:4}]}),2);
 assert.equal(result.length,2);assert.equal(result[0].photo,1);assert.equal('tools' in photoFactPayload([]),false);
});
test('metadata must explicitly reference the exact product URL and matching title',()=>{
 const html=(u:string)=>'<script type="application/ld+json">'+JSON.stringify({'@type':'Product',url:u,name,material:'Rayon'})+'</script>';
 assert.equal(metadataFacts(html(url),url,name).length,2);assert.equal(metadataFacts(html(url+'9'),url,name).length,0);
 assert.equal(metadataFacts('<html>Access denied</html>',url,name).length,0);
});
test('research preserves old description, does not invent and skips conflicting prices',()=>{
 const facts=parseURLFacts(response({same_product:true,title:name,facts:[title,material,{kind:'size',value:'M',quote:'Ukuran M'},{kind:'price',value:'Rp100.000',quote:'Rp100.000'},{kind:'price',value:'Rp120.000',quote:'Rp120.000'}]}),url,name);
 const r=researchResult(facts,'Abaya panjang.',url,'retrieved','not_requested');
 assert.match(r.description??'',/^Abaya panjang\./);assert.match(r.description??'',/Rayon/);assert.deepEqual(r.sizes,['M']);assert.equal(r.price,null);
 const empty=researchResult([],'Abaya panjang.',null,'unavailable','not_requested');assert.equal(empty.description,null);assert.deepEqual(empty.sizes,[]);
});

test('auto OCR requires matching archives, skips Lookbook and prioritizes size charts',()=>{
 const images=['Size chart','Lookbook','regular','regular','regular','regular'].map((alt,i)=>({alt,position:i,id:String(i),url:'p/'+i+'-1080.webp'}));
 assert.deepEqual(selectOriginals('p',images,[]),[]);
 assert.deepEqual(selectOriginals('p',images,images.slice(0,5).map(p=>'p/'+p.id+'-photo-master')),['p/0-1080.webp','p/4-1080.webp','p/3-1080.webp']);
});
test('OCR tables keep row evidence, no size inferred from unlabeled measurements',()=>{
 const facts=parsePhotoFacts(response({facts:['XL | LD 108 cm','M | LD 96 cm','LD 100 cm'].map(value=>({kind:'measurement',value,quote:value,photo:2}))}),2);
 const out=researchResult(facts,'',null,'not_requested','retrieved');
 assert.deepEqual(out.sizes,['XL','M']);assert.equal(facts.find(f=>f.kind==='size')?.photo,2);
 assert.match(out.description??'',/LD 108 cm/);
});
test('Afada identity alone offers a concise alternative without invented details',()=>{
 const facts=parseURLFacts(response({same_product:true,title:name,facts:[title,{kind:'shop',value:'AFADA HIJAB OFFICIAL',quote:'AFADA HIJAB OFFICIAL'}]}),url,name);
 const out=researchResult(facts,name,url,'retrieved','not_requested');
 assert.equal(out.description,name+' dari toko AFADA HIJAB OFFICIAL.');assert.deepEqual(out.colors,[]);
});

test('catalog size labels are quoted and never inferred from dimensions',()=>{
 assert.deepEqual(catalogSizes('LD 90 cm\nJumbo tidak tersedia\nContoh: XL'),[]);
 assert.deepEqual(catalogSizes('* **Ukuran:** All Size — LD 110 cm\nUkuran: All Size').map(v=>v.value),['All Size']);
 assert.deepEqual(catalogSizes('Standar (estimasi BB 40–60 kg):\nSuper Jumbo (estimasi BB 80–100 kg):').map(v=>v.value),['Standar','Super Jumbo']);
});
test('include the leading seller label alongside trailing charts',()=>{
 const images=[0,1,2,3].map(position=>({id:String(position),position,url:'p/'+position+'-1080.webp',alt:''}));
 assert.deepEqual(selectOriginals('p',images,images.map(p=>'p/'+p.id+'-photo-master')),['p/0-1080.webp','p/3-1080.webp','p/2-1080.webp']);
});
test('retain all 55 existing colors and deduplicate incoming labels',()=>{
 const old=Array.from({length:55},(_,i)=>'Color '+i);
 assert.deepEqual(mergeVariants(old,['COLOR 1','Black','black','A,B']),[...old,'Black']);
});
test('measurements require explicit units and ignore estimates',()=>{
 assert.deepEqual(measurements('Lingkar Dada (LD) 110 cm | Panjang Baju 130 cm | Lebar Bahu ± 42 cm | Panjang rok 90').map(r=>r.cm),[110,130]);
});
test('next batch is disjoint and old copy cannot be replaced by a bare heading',()=>{
 const images=[0,1,2,3,4,5].map(position=>({id:String(position),position,url:'p/'+position+'-1080.webp',alt:''}));
 const masters=images.map(p=>'p/'+p.id+'-photo-master');
 assert.equal(new Set([...selectOriginals('p',images,masters),...selectOriginals('p',images,masters,1)]).size,6);
 const facts=parseURLFacts(response({same_product:true,title:name,facts:[title,{kind:'shop',value:'AFADA HIJAB OFFICIAL',quote:'AFADA HIJAB OFFICIAL'}]}),url,name);
 assert.equal(researchResult(facts,'Bahan rayon. Panjang baju 125 cm.',url,'retrieved','not_requested').description,null);
});