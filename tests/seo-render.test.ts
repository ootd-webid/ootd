import test from 'node:test';
import assert from 'node:assert/strict';
import {publicMetadata,sitemap} from '../cloudflare/seo';
import {type SeoCatalog} from '../cloudflare/seo-render';
import {photoAlt,productDescription} from '../lib/seo-content';
import {catalogImageSizes} from '../lib/catalog-image-sizes';
import {readFileSync} from 'node:fs';
const id='33333333-3333-4333-8333-333333333333';
const item={id:'a',slug:'baju-koko',name:'Kemeja koko <embos>',price:74800,category_id:'c',status:'active',marketplace:'shopee',note:'Bahan rayon </script><script>alert(1)</script>',sizes:['M'],colors:['Hitam'],price_checked_at:null,created_at:'2026-12-01',product_images:[{id,position:0,alt:'Foto 1'}]};
const data:SeoCatalog={categories:[{id:'c',name:'Busana Muslim',slug:'busana-muslim'}],products:[item],settings:[],received:1};
const shell=()=>new Response('<html><head><title>Preview</title><meta name="robots" content="noindex,nofollow"></head><body><div id="root"></div></body></html>');
const url=(path='')=>new URL('https://ootd.web.id/'+path);
test('raw product HTML includes visible facts, safe JSON-LD, canonical and image without JavaScript',async()=>{
 const res=await publicMetadata(shell(),url('?produk=baju-koko&src=wa'),'GET',undefined,async()=>data);
 assert.equal(res.status,200);assert.equal(res.headers.get('x-robots-tag'),null);
 const html=await res.text();assert.match(html,/<h1>Kemeja koko &lt;embos&gt;<\/h1>/);assert.match(html,/Rp74\.800/);assert.ok(html.includes('/thumb/'+id));assert.ok(html.includes('https://ootd.web.id/?produk=baju-koko"'));assert.ok(!html.includes('<script>alert(1)</script>'));
 const json=JSON.parse(html.match(/<script type="application\/ld\+json">([^]*?)<\/script>/)![1]);const product=json['@graph'].find((x:{'@type':string})=>x['@type']==='Product');
 assert.equal(product.offers.price,74800);assert.equal(product.offers.priceCurrency,'IDR');assert.equal(product.offers.availability,undefined);assert.equal(product.aggregateRating,undefined);assert.equal(product.offers.seller,undefined);assert.equal(product.offers.url,undefined);assert.equal(product.offers.shippingDetails,undefined);assert.equal(product.offers.hasMerchantReturnPolicy,undefined);assert.equal(product.review,undefined);assert.equal(product.gtin,undefined);
 assert.equal(json['@graph'].find((x:{'@type':string})=>x['@type']==='ItemPage').mainEntity['@id'],product['@id']);
 assert.ok(html.includes('id="ootd-initial-catalog"'));
});
test('home renders actual product links, filters stay noindex, missing products are 404 and outages retryable',async()=>{
 const home=await publicMetadata(shell(),url(),'GET',undefined,async()=>data);assert.match(await home.text(),/href="https:\/\/ootd.web.id\/\?produk=baju-koko"/);
 const missing=await publicMetadata(shell(),url('?produk=missing'),'GET',undefined,async()=>({...data,products:[]}));assert.equal(missing.status,404);
 const filter=await publicMetadata(shell(),url('?q=koko'),'GET',undefined,async()=>{throw Error('must not query');});assert.equal(filter.headers.get('x-robots-tag'),'noindex, follow');
 const outage=await publicMetadata(shell(),url('?produk=baju-koko'),'HEAD',undefined,async()=>{throw Error('offline');});assert.equal(outage.status,503);assert.equal(outage.headers.get('retry-after'),'300');assert.equal(outage.headers.get('x-robots-tag'),null);assert.equal(await outage.text(),'');
});
test('sitemap includes crawlable stable image URL and excludes invalid IDs',async()=>{
 const r=await sitemap(async()=>Response.json([{slug:'baju-koko',product_images:[{id,position:0},{id:'invalid',position:1}]}]));
 const xml=await r.text();assert.ok(xml.includes('<image:loc>https://ootd.web.id/thumb/'+id+'</image:loc>'));assert.ok(!xml.includes('/thumb/invalid'));
});
test('automatic description and alt text use real product details only',()=>{
 assert.equal(photoAlt(item,'Foto 1'),'Kemeja koko <embos>');assert.ok(productDescription(item).length<=160);
});

import worker from '../cloudflare/worker';
test('production Worker returns crawlable HTML and isolates private studio from public catalog',async()=>{
 const original=globalThis.fetch;let calls=0;
 const env={ASSETS:{fetch:async()=>shell()}};
 try{
  globalThis.fetch=async(input)=>{calls++;const u=new URL(String(input));if(u.pathname.endsWith('/categories'))return Response.json(data.categories);if(u.pathname.endsWith('/settings'))return Response.json([]);if(u.pathname.endsWith('/products'))return Response.json(u.searchParams.get('slug')==='eq.missing'?[]:data.products);return new Response(null,{status:404});};
  const home=await worker.fetch(new Request('https://ootd.web.id/'),env);
  assert.match(home.headers.get('content-security-policy')??'', /script-src [^;]*https:\/\/static\.cloudflareinsights\.com/);
  assert.match(home.headers.get('cache-control')??'', /no-transform/);
  assert.equal(home.status,200);assert.match(await home.text(),/data-ootd-prerender="true"/);
  const detail=await worker.fetch(new Request('https://ootd.web.id/?produk=baju-koko'),env);assert.equal(detail.status,200);assert.match(await detail.text(),/application\/ld\+json/);
  const missing=await worker.fetch(new Request('https://ootd.web.id/?produk=missing'),env);assert.equal(missing.status,404);
  const before=calls;const studio=await worker.fetch(new Request('https://studio.ootd.web.id/'),env);assert.equal(studio.headers.get('x-robots-tag'),'noindex, nofollow');assert.doesNotMatch(studio.headers.get('content-security-policy')??'',/cloudflareinsights/);assert.equal(calls,before);assert.ok(!(await studio.text()).includes('ootd-initial-catalog'));
 }finally{globalThis.fetch=original;}
});
test('metadata replacement treats product dollar sequences as literal text',async()=>{
 const res=await publicMetadata(shell(),url('?produk=baju-koko'),'GET',undefined,async()=>({...data,products:[{...item,name:'Koko $& special'}]}));
 const html=await res.text();assert.ok(html.includes('<title>Koko $&amp; special | OOTD</title>'));
});

test('canonical category pages render actual scoped products; empty categories and filters stay noindex',async()=>{
 const load=async(slug:string|null,category?:string)=>{assert.equal(slug,null);assert.ok(category);return data;};
 const r=await publicMetadata(shell(),url('?kategori=busana-muslim&src=ig'),'GET',undefined,load);
 assert.equal(r.status,200);assert.equal(r.headers.get('x-robots-tag'),null);const h=await r.text();assert.match(h,/<title>Rekomendasi Busana Muslim \| OOTD<\/title>/);assert.ok(h.includes('rel="canonical" href="https://ootd.web.id/?kategori=busana-muslim"'));assert.ok(h.includes('CollectionPage'));assert.match(h,/<div class="category-heading"><h1>Rekomendasi Busana Muslim<\/h1>/);assert.ok(h.includes('?produk=baju-koko'));
 const empty=await publicMetadata(shell(),url('?kategori=busana-muslim'),'GET',undefined,async()=>({...data,products:[]}));assert.equal(empty.headers.get('x-robots-tag'),'noindex, follow');
 const invalid=await publicMetadata(shell(),url('?kategori=missing'),'GET',undefined,load);assert.equal(invalid.status,404);
 for(const q of ['?kategori=tersimpan','?kategori=busana-muslim&q=koko','?kategori=busana-muslim&urut=rendah']){const x=await publicMetadata(shell(),url(q),'GET',undefined,async()=>{throw Error('unexpected');});assert.equal(x.headers.get('x-robots-tag'),'noindex, follow');}
});

test('public rendered product description preserves facts without glossary or internal labels',async()=>{const res=await publicMetadata(shell(),url('?produk=baju-koko'),'GET',undefined,async()=>({...data,products:[{...item,name:'Jilbab Bergo',note:'Bahan rayon viscose.',product_images:[{id,position:0,alt:'Visual AI: Jilbab Bergo'}]}]}));const html=await res.text();assert.match(html,/Bahan rayon viscose/);assert.doesNotMatch(html,/Jilbab bergo merupakan hijab instan|Rayon viscose adalah/);assert.doesNotMatch(html,/alt="Visual AI:|Tautan afiliasi|Foto utama ditata/);});

test('prerender uses responsive card sizes and a single high-priority image',async()=>{const res=await publicMetadata(shell(),url(),'GET',undefined,async()=>({...data,products:[item,...Array.from({length:4},(_,i)=>({...item,id:'b'+i,slug:'baju-lain-'+i}))],received:5}));const html=await res.text();assert.equal((html.match(/fetchpriority="high"/g)||[]).length,1);assert.ok(html.includes('sizes="(max-width: 359px) calc(50vw - 15px), (max-width: 620px) calc(50vw - 19px)'));assert.doesNotMatch(html,/sizes="auto, /);assert.equal((html.match(/loading="eager"/g)||[]).length,4);assert.equal((html.match(/loading="lazy"/g)||[]).length,1);});

test('detail prerender uses the same full photo as the interactive detail gallery',async()=>{const res=await publicMetadata(shell(),url('?produk=baju-koko'),'GET',undefined,async()=>data);assert.match(await res.text(),new RegExp('src="https://ootd\\.web\\.id/thumb/'+id+'\\?size=full"'));});

test('prerender photo links retain an accessible name for products with no images',async()=>{const res=await publicMetadata(shell(),url(),'GET',undefined,async()=>({...data,products:[{...item,product_images:[]}]}));assert.match(await res.text(),/class="card-photo-link" aria-label="Kemeja koko &lt;embos&gt;"/);});

test('phone catalogue stays two columns with matching responsive image sizes',()=>{
 const sizes=catalogImageSizes();assert.ok(sizes.includes('(max-width: 620px) calc(50vw - 19px)'));
 const css=readFileSync(new URL('../app/styles/storefront.css',import.meta.url),'utf8');
 assert.match(css,/@media \(min-width:360px\) and \(max-width:620px\)\{\s*\.catalog-editorial \.product-grid\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
 assert.doesNotMatch(css,/@media \(min-width:360px\) and \(max-width:620px\)\{\s*\.catalog-editorial \.product-grid\{grid-template-columns:repeat\(3,/);
 assert.match(css,/\.catalog-editorial\[data-tablet-columns="3"\] \.product-grid\{grid-template-columns:repeat\(3,/);
 assert.match(css,/\.catalog-editorial\[data-tablet-columns="4"\] \.product-grid\{grid-template-columns:repeat\(4,/);
});

test('sitemap discovers nonempty visible categories and skips explicit hidden categories',async()=>{
 const r=await sitemap(async()=>Response.json([
  {slug:'baju-koko',categories:{slug:'busana-muslim',is_visible:true}},
  {slug:'gamis',categories:{slug:'busana-muslim',is_visible:true}},
  {slug:'produk-tersembunyi',categories:{slug:'kategori-tersembunyi',is_visible:false}},
 ]));
 const xml=await r.text();
 assert.equal(xml.split('<loc>https://ootd.web.id/?kategori=busana-muslim</loc>').length,2);
 assert.ok(!xml.includes('tersembunyi'));
});
test('public information is prerendered with a specific description and its own canonical',async()=>{
 const r=await publicMetadata(shell(),url('?halaman=kebijakan-privasi'),'GET',undefined,undefined,async slug=>{
  assert.equal(slug,'kebijakan-privasi');return '<main id="main-content" data-ootd-prerender="true"><h1>Kebijakan privasi</h1></main>';
 });
 const html=await r.text();
 assert.equal(r.status,200);
 assert.ok(html.includes('<h1>Kebijakan privasi</h1>'));
 assert.ok(html.includes('href="https://ootd.web.id/?halaman=kebijakan-privasi"'));
 assert.ok(html.includes('pemrosesan kata pencarian'));
});


test('prerender footer keeps the five aligned information links without duplicate email',async()=>{
 const r=await publicMetadata(shell(),url(),'GET',undefined,async()=>data);
 const html=await r.text();
 const footer=html.match(/<footer class="site-footer">([^]*?)<\/footer>/)?.[1]??'';
 assert.equal((footer.match(/<a href=/g)||[]).length,5);
 assert.match(footer,/href="\/\?halaman=kontak"/);
 assert.doesNotMatch(footer,/mailto:|ootd\.web\.id@gmail\.com/);
});

test('home identity is consistent in HTML and structured data, with or without a catalog renderer',async()=>{
 for(const loader of [undefined,async()=>data]){
  const r=await publicMetadata(shell(),url(),'GET',undefined,loader);
  const html=await r.text();
  assert.match(html,/<title>Outfit Of The Deen \| Fashion Muslim &amp; Muslimah<\/title>/);
  assert.ok(html.includes('property="og:site_name" content="Outfit Of The Deen"'));
  assert.ok(html.includes('name="description" content="Outfit Of The Deen — Wear Your Values.'));
  const graph=JSON.parse(html.match(/<script type="application\/ld\+json">([^]*?)<\/script>/)![1])['@graph'];
  const website=graph.find((x:{'@type':string})=>x['@type']==='WebSite');
  const org=graph.find((x:{'@type':string})=>x['@type']==='Organization');
  assert.equal(website.name,'Outfit Of The Deen');assert.deepEqual(website.alternateName,['OOTD','ootd.web.id']);
  assert.equal(org.name,website.name);assert.equal(org.slogan,'Wear Your Values.');
  assert.equal(org.logo,'https://ootd.web.id/brand-logo.png');
  if(loader)assert.ok(html.includes('Outfit Of The Deen · Wear Your Values.'));
 }
});

test('server catalogue has one width container and detail uses the interactive main layout',async()=>{
 const home=await publicMetadata(shell(),url(),'GET',undefined,async()=>data);
 assert.match(await home.text(),/<main id="main-content" data-ootd-prerender="true"><section class="wrap catalog catalog-editorial" data-tablet-columns="2" id="etalase">/);
 const detail=await publicMetadata(shell(),url('?produk=baju-koko'),'GET',undefined,async()=>data);
 assert.match(await detail.text(),/<main id="main-content" class="wrap inner-page" data-ootd-prerender="true">/);
});

test('public first paint uses the live catalogue layout and avoids the retired heading',async()=>{
 const res=await publicMetadata(shell(),url(),'GET',undefined,async()=>({...data,products:[{...item,product_images:[]}]}));
 const html=await res.text();
 assert.match(html,/<header class="site-header site-header-home"[\s\S]*?<main id="main-content"/);
 assert.match(html,/<div class="catalog-controls"><nav class="fashion-categories"/);
 assert.match(html,/class="chip" aria-current="page" href="\/#etalase">Semua/);
 assert.match(html,/class="fashion-card-price"><b>Rp74\.800<\/b>/);
 assert.match(html,/class="catalog-image-frame"><div class="missing-photo"/);
 assert.doesNotMatch(html,/<h2>Etalase fashion<\/h2>/);
});

test('mixed product and information URLs follow the public UI route without indexing the duplicate',async()=>{
 const response=await publicMetadata(shell(),url('?produk=baju-koko&halaman=kontak'),'GET',
  async()=>{throw Error('product lookup should not run');},
  async()=>{throw Error('product catalog should not load');},
  async page=>{assert.equal(page,'kontak');return '<main><h1>Kontak</h1></main>';});
 const html=await response.text();
 assert.equal(response.status,200);
 assert.equal(response.headers.get('x-robots-tag'),'noindex, follow');
 assert.ok(html.includes('<title>Kontak | OOTD</title>'));
 assert.ok(html.includes('rel="canonical" href="https://ootd.web.id/?halaman=kontak"'));
 assert.ok(html.includes('<h1>Kontak</h1>'));
 const product=await publicMetadata(shell(),url('?produk=baju-koko&produk=lain'),'GET',undefined,async()=>data);
 assert.equal(product.headers.get('x-robots-tag'),'noindex, follow');
 assert.ok((await product.text()).includes('rel="canonical" href="https://ootd.web.id/?produk=baju-koko"'));
});

test('the same catalog title reaches the card, detail, seed, and product metadata',async()=>{
 const catalog={...data,products:[{...item,name:'Cek Kemeja Koko Embos | Judul Marketplace'}]};
 const home=await publicMetadata(shell(),url(),'GET',undefined,async()=>catalog);
 assert.match(await home.text(),/<h3 class="catalog-product-name"><a [^>]*>Kemeja Koko Embos<\/a>/);
 const product=await publicMetadata(shell(),url('?produk=baju-koko'),'GET',undefined,async()=>catalog);
 const html=await product.text();
 assert.match(html,/<title>Kemeja Koko Embos \| OOTD<\/title>/);
 assert.match(html,/<h1>Kemeja Koko Embos<\/h1>/);
 assert.match(html,/"@type":"Product"[^}]*"name":"Kemeja Koko Embos"/);
 assert.doesNotMatch(html,/Judul Marketplace/);
});

test('canonical output removes conflicting preview metadata while keeping site verification',async()=>{
 const source=new Response('<html><head><title>Preview</title><meta content="noindex" name="googlebot"><meta name="robots" content="noindex"><link href="https://preview.invalid/" rel="canonical"><meta name="description" content="Old"><meta name="google-site-verification" content="verification-fixture"></head><body><div id="root"></div></body></html>');
 const r=await publicMetadata(source,url('?produk=baju-koko&src=wa'),'GET',undefined,async()=>data);const html=await r.text();
 assert.equal(r.status,200);assert.equal((html.match(/rel="canonical"/g)||[]).length,1);assert.equal((html.match(/name="robots"/g)||[]).length,1);assert.equal((html.match(/name="description"/g)||[]).length,1);
 assert.doesNotMatch(html,/noindex|preview\.invalid|name="googlebot"/);assert.match(html,/name="google-site-verification"/);
});
test('missing information prerender is a temporary failure, not an indexable empty page',async()=>{
 for(const method of ['GET','HEAD']){const r=await publicMetadata(shell(),url('?halaman=kontak'),method,undefined,undefined,async()=>null);assert.equal(r.status,503);assert.equal(r.headers.get('Retry-After'),'300');assert.equal(r.headers.get('X-Robots-Tag'),null);}
});
test('catalog sitemap fallback retains public category and image coverage',async()=>{
 let calls=0;const r=await sitemap(async()=>++calls===1?new Response(null,{status:503}):Response.json([{slug:'baju-koko',categories:{slug:'busana-muslim',is_visible:true},product_images:[{id,position:0}]}]));
 const xml=await r.text();assert.equal(r.status,200);assert.equal(calls,2);assert.match(xml,/kategori=busana-muslim/);assert.ok(xml.includes('/thumb/'+id));
});

test('campaign parameters preserve crawlable landing content and a clean canonical',async()=>{
 for(const [route,canonical] of [['','/'],['produk=baju-koko','/?produk=baju-koko'],['kategori=busana-muslim','/?kategori=busana-muslim']]){
  const query='?'+(route?route+'&':'')+'fbclid=example&gclid=example&utm_id=campaign&src=ig';
  const r=await publicMetadata(shell(),url(query),'GET',undefined,async()=>data);
  assert.equal(r.status,200);assert.equal(r.headers.get('x-robots-tag'),null);
  const h=await r.text();assert.ok(h.includes('rel="canonical" href="https://ootd.web.id'+canonical+'"'));assert.match(h,/data-ootd-prerender="true"/);
 }
});
test('noncanonical route variants keep the actual page and noindex without changing the canonical URL',async()=>{
 for(const query of ['?produk=baju-koko&kategori=hijab','?produk=baju-koko&q=koko','?produk=baju-koko&unknown=1']){
  const r=await publicMetadata(shell(),url(query),'GET',undefined,async()=>data);assert.equal(r.status,200);assert.equal(r.headers.get('x-robots-tag'),'noindex, follow');const h=await r.text();assert.match(h,/<h1>Kemeja koko &lt;embos&gt;<\/h1>/);assert.ok(h.includes('rel="canonical" href="https://ootd.web.id/?produk=baju-koko"'));
 }
 const info=await publicMetadata(shell(),url('?halaman=kontak&q=koko'),'GET',undefined,undefined,async()=>'<main><h1>Kontak</h1></main>');
 assert.equal(info.headers.get('x-robots-tag'),'noindex, follow');
 const outage=await publicMetadata(shell(),url('?produk=baju-koko&q=koko'),'HEAD',undefined,async()=>{throw Error('offline');});
 assert.equal(outage.status,503);assert.equal(outage.headers.get('x-robots-tag'),null);
});

test('product graph uses full public images and an actual category breadcrumb',async()=>{
 const r=await publicMetadata(shell(),url('?produk=baju-koko'),'GET',undefined,async()=>({...data,products:[{...item,marketplace:'lazada',product_images:[...item.product_images,{id,position:1,alt:'Foto 2'}]}]}));
 const html=await r.text(),graph=JSON.parse(html.match(/<script type="application\/ld\+json">([^]*?)<\/script>/)![1])['@graph'];
 const product=graph.find((x:{'@type':string})=>x['@type']==='Product');
 assert.deepEqual(product.image,['https://ootd.web.id/thumb/'+id+'?size=full']);
 assert.match(html,/property="og:image" content="https:\/\/ootd.web.id\/thumb\/[^"]+\?size=full"/);
 assert.match(html,/Transaksi berlangsung di Lazada/);
 const crumbs=graph.find((x:{'@type':string})=>x['@type']==='BreadcrumbList').itemListElement;
 assert.deepEqual(crumbs.map((x:{position:number;item:string})=>[x.position,x.item]),[[1,'https://ootd.web.id/'],[2,'https://ootd.web.id/?kategori=busana-muslim'],[3,'https://ootd.web.id/?produk=baju-koko']]);
});
test('category schema describes the actual category and only lists the rendered cards',async()=>{
 const products=Array.from({length:24},(_,i)=>({...item,id:'p'+i,slug:'koko-'+i}));
 const r=await publicMetadata(shell(),url('?kategori=busana-muslim'),'GET',undefined,async()=>({...data,products,received:24}));
 const html=await r.text(),graph=JSON.parse(html.match(/<script type="application\/ld\+json">([^]*?)<\/script>/)![1])['@graph'];
 const page=graph.find((x:{'@type':string})=>x['@type']==='CollectionPage');
 assert.match(page.description,/busana Muslim dan Muslimah/);
 assert.equal(page.inLanguage,'id');
 assert.equal(page.mainEntity.itemListElement.length,(html.match(/class="catalog-product-name"/g)||[]).length);
 assert.ok(page.mainEntity.itemListElement.every((x:{url:string})=>html.includes('href="'+x.url+'"')));
 assert.match(html,/<meta name="description" content="Jelajahi pilihan busana Muslim dan Muslimah/);
});
test('category metadata is distinct, bounded and safe for unknown categories',async()=>{
 const {categoryDescription}=await import('../lib/seo-content');
 const slugs=['busana-muslim','hijab','atasan','bawahan','dress','setelan','outer','tas','sepatu','aksesoris','lainnya'];
 const descriptions=slugs.map(slug=>categoryDescription({slug,name:slug}));
 assert.equal(new Set(descriptions).size,slugs.length);
 assert.ok(descriptions.every(x=>x.length>=50&&x.length<=160));
 assert.match(categoryDescription({slug:'constructor',name:'Koleksi Baru'}),/Koleksi Baru/);
});

test('public catalog HTML hides inventory counts and legacy discovery heading',async()=>{
 const home=await publicMetadata(shell(),url(),'GET',undefined,async()=>data);
 const html=await home.text();assert.doesNotMatch(html,/<p class="catalog-feedback">\s*\d+ produk/);assert.doesNotMatch(html,/<h2>Pilihan hari ini<\/h2>/);
});
