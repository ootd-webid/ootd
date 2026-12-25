import test from 'node:test';import assert from 'node:assert/strict';
import {journalSlug,journalBlocks,journalValidation} from '../lib/journal';
import {journalResponse} from '../cloudflare/journal';
const article={id:'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',slug:'panduan-hijab',title:'Panduan hijab <script>',excerpt:'Ringkasan untuk memilih jilbab sehari-hari.',body:'## Pilih bahan\n\nTeks <img src=x onerror=alert(1)> untuk panduan.',topic:'Panduan',product_ids:[],published_at:'2026-12-05T00:00:00Z',updated_at:'2026-12-05T00:00:00Z'};
const mock=(items:unknown[])=>async(input:RequestInfo|URL)=>{const u=new URL(String(input));assert.equal(u.searchParams.get('status'),'eq.published');return Response.json(items);};
test('journal slug, structured paragraphs and publish completeness',()=>{assert.equal(journalSlug('Gaya & Bahan!'),'gaya-bahan');assert.deepEqual(journalBlocks('## Judul\n\nTeks'),[{type:'h2',text:'Judul'},{type:'p',text:'Teks'}]);assert.ok(journalValidation(article,true));});
test('journal renders safe article with canonical and Article schema',async()=>{const r=await journalResponse(new Request('https://ootd.web.id/journal/panduan-hijab'),mock([article]));const html=await r.text();assert.equal(r.status,200);assert.ok(html.includes('https://ootd.web.id/journal/panduan-hijab'));assert.ok(html.includes('&lt;script&gt;'));assert.ok(!html.includes('<img src=x'));assert.ok(html.includes('"@type":"Article"'));});
test('missing article is 404 and empty journal is not indexed',async()=>{const r=await journalResponse(new Request('https://ootd.web.id/journal/unknown'),mock([]));assert.equal(r.status,404);const home=await journalResponse(new Request('https://ootd.web.id/journal'),mock([]));assert.equal(home.status,200);assert.match(home.headers.get('X-Robots-Tag')??'',/noindex/);});
test('journal sitemap contains published URLs',async()=>{const r=await journalResponse(new Request('https://ootd.web.id/journal/sitemap.xml'),mock([{slug:'panduan-hijab'}]));assert.match(await r.text(),/journal\/panduan-hijab/);});

test('Journal uses manual redirect in Workers and falls back to the anonymous edge endpoint',async()=>{let calls=0;const fetcher:typeof fetch=async(input,init)=>{calls++;assert.equal(init?.redirect,'manual');const u=new URL(String(input));if(calls===1){assert.ok(u.pathname.endsWith('/rest/v1/ootd_journal_articles'));return new Response(null,{status:503});}if(calls===2){assert.ok(u.pathname.endsWith('/ootd-public/journal/article'));assert.equal(u.searchParams.get('slug'),'panduan-hijab');}else{assert.ok(u.pathname.endsWith('/rest/v1/ootd_journal_articles'));assert.equal(u.searchParams.get('limit'),'19');}return Response.json([article]);};const r=await journalResponse(new Request('https://ootd.web.id/journal/panduan-hijab'),fetcher);assert.equal(r.status,200);assert.equal(calls,3);assert.match(await r.text(),/Panduan hijab/);});
test('Journal outage is retryable and does not incorrectly deindex published pages',async()=>{const offline:typeof fetch=async()=>new Response(null,{status:503});const r=await journalResponse(new Request('https://ootd.web.id/journal/panduan-hijab'),offline);assert.equal(r.status,503);assert.equal(r.headers.get('x-robots-tag'),null);assert.equal(r.headers.get('retry-after'),'300');const map=await journalResponse(new Request('https://ootd.web.id/journal/sitemap.xml'),offline);assert.equal(map.status,503);assert.match(map.headers.get('content-type')??'',/^text\/plain/);});

test('Journal shares storefront theme bootstrap and removes repeated commission copy',async()=>{const p={id:'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',slug:'hijab',name:'Hijab',price:10000,status:'active',product_images:[]};const fetcher:typeof fetch=async input=>Response.json(String(input).includes('/rest/v1/products')?[p]:[{...article,product_ids:[p.id]}]);const r=await journalResponse(new Request('https://ootd.web.id/journal/panduan-hijab'),fetcher);assert.equal(r.status,200);const html=await r.text();assert.match(html,/data-theme="light"/);assert.match(html,/src="\/theme-init.js"/);assert.match(html,/href="\/journal-theme.css"/);assert.match(html,/src="\/journal-theme.js"/);assert.match(html,/aria-label="Ganti tema"/);assert.match(html,/Pilihan produk OOTD/);assert.ok(!html.includes('Tautan pembelian pada halaman produk dapat memberikan komisi kepada OOTD.'));assert.ok(!html.includes('prefers-color-scheme:dark'));});

test('article renders large high-resolution cover below metadata, with product grid',async()=>{const p={id:'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',slug:'hijab',name:'Hijab',price:10000,status:'active',product_images:[{id:'cccccccc-cccc-cccc-cccc-cccccccccccc',position:0}]};const fetcher:typeof fetch=async input=>Response.json(String(input).includes('/rest/v1/products')?[p]:[{...article,product_ids:[p.id]}]);const r=await journalResponse(new Request('https://ootd.web.id/journal/panduan-hijab'),fetcher);const html=await r.text();assert.equal(r.status,200);assert.match(html,/<header class="article-head has-cover">[\s\S]*?<h1>[\s\S]*?<img class="cover"[\s\S]*?<\/header><div class="prose">/);assert.match(html,/class="recommend-grid"/);assert.match(html,/class="cover" src="[^"]+\?size=full"/);});

test('Journal lists ready narration and defers media until playback',async()=>{
 const ready={...article,ootd_journal_audio_jobs:[{state:'ready',duration_seconds:125,article_revision:3}]};
 const home=await journalResponse(new Request('https://ootd.web.id/journal'),mock([ready]));assert.match(await home.text(),/dengarkan=1#narasi/);
 const detail=await journalResponse(new Request('https://ootd.web.id/journal/panduan-hijab'),mock([ready]));const html=await detail.text();
 assert.match(html,/<audio hidden preload="none" src="\/journal\/panduan-hijab\/audio\?revision=3"/);assert.match(html,/2:05/);
 const failed=await journalResponse(new Request('https://ootd.web.id/journal/panduan-hijab'),mock([{...ready,ootd_journal_audio_jobs:[{state:'failed',duration_seconds:125,article_revision:3}]}]));
 assert.ok(!(await failed.text()).includes('<audio'));
});
test('audio route validates the revision and signed private storage location',async()=>{
 const href='https://iwpnvfoyjxhgaiegnaza.supabase.co/storage/v1/object/sign/ootd-journal-audio/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa/bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb.mp3?token=fixture';
 const fetcher:typeof fetch=async(input,init)=>{const u=new URL(String(input));assert.equal(u.searchParams.get('slug'),'panduan-hijab');assert.equal(u.searchParams.get('revision'),'3');assert.equal(init?.redirect,'manual');return Response.json({url:href});};
 const base='https://ootd.web.id/journal/panduan-hijab/audio';
 const ready=await journalResponse(new Request(base+'?revision=3'),fetcher);assert.equal(ready.status,302);assert.equal(ready.headers.get('location'),href);
 assert.equal((await journalResponse(new Request(base+'?revision=3&revision=4'),fetcher)).status,404);
 assert.equal((await journalResponse(new Request(base+'?revision=3'),async()=>Response.json({url:'https://evil.invalid/audio.mp3'}))).status,503);
 assert.equal((await journalResponse(new Request(base+'?revision=3'),async()=>new Response(null,{status:404}))).status,404);
});

test('Journal tracking links preserve the canonical article URL and archive visibility',async()=>{
 const req=new Request('https://ootd.web.id/journal/panduan-hijab?src=facebook');
 const active=await journalResponse(req,mock([article]));
 assert.equal(active.status,200);
 assert.ok((await active.text()).includes('rel="canonical" href="https://ootd.web.id/journal/panduan-hijab"'));
 const archived=await journalResponse(req,mock([]));assert.equal(archived.status,404);
 const sitemap=await journalResponse(new Request('https://ootd.web.id/journal/sitemap.xml'),mock([]));
 assert.ok(!(await sitemap.text()).includes('/journal/panduan-hijab'));
});

test('Journal marks only narrated title and body when audio is ready',async()=>{
 const ready={...article,ootd_journal_audio_jobs:[{state:'ready',duration_seconds:125,article_revision:3}]};
 const r=await journalResponse(new Request('https://ootd.web.id/journal/panduan-hijab'),mock([ready]));const html=await r.text();
 assert.match(html,/<h1><span data-narration-title>Panduan hijab &lt;script&gt;<\/span><\/h1>/);
 assert.match(html,/<h2 data-narration-block>Pilih bahan<\/h2>/);
 assert.match(html,/<p data-narration-block>Teks &lt;img/);
 assert.match(html,/class="narration-follow"[^>]+aria-pressed="true"/);assert.match(html,/class="narration-progress" type="range"/);assert.doesNotMatch(html,/<audio[^>]+\bcontrols\b/);assert.doesNotMatch(html,/Suara AI|Sorotan kalimat mengikuti|class="narration-status"/);
 assert.doesNotMatch(html,/<p class="intro"[^>]*data-narration/);
 const plain=await journalResponse(new Request('https://ootd.web.id/journal/panduan-hijab'),mock([article]));
 assert.doesNotMatch(await plain.text(),/data-narration-(title|block)/);
});

test('custom audio player sits above the full-size article cover',async()=>{
 const p={id:'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',slug:'hijab',name:'Hijab',price:10000,status:'active',product_images:[{id:'cccccccc-cccc-cccc-cccc-cccccccccccc',position:0}]};
 const ready={...article,product_ids:[p.id],ootd_journal_audio_jobs:[{state:'ready',duration_seconds:125,article_revision:3}]};
 const fetcher:typeof fetch=async input=>Response.json(String(input).includes('/rest/v1/products')?[p]:[ready]);
 const html=await (await journalResponse(new Request('https://ootd.web.id/journal/panduan-hijab'),fetcher)).text();
 assert.match(html,/<h1>[\s\S]*?<section id="narasi" class="narration"[\s\S]*?<img class="cover" src="[^"]+\?size=full"/);
 assert.match(html,/class="narration-play" aria-label="Putar audio"/);
 assert.match(html,/class="narration-auto"[^>]+aria-pressed="false"/);
 assert.doesNotMatch(html,/class="narration-title"|class="narration-note"|<audio[^>]+\bcontrols\b|\bdownload=/);
});

test('journal article exposes the official publisher and stable search icon',async()=>{
 const r=await journalResponse(new Request('https://ootd.web.id/journal/panduan-hijab'),mock([article]));const html=await r.text();
 assert.equal(r.status,200);
 assert.ok(html.includes('property="og:site_name" content="Outfit Of The Deen"'));
 assert.ok(html.includes('rel="icon" type="image/png" sizes="96x96" href="/favicon-96.png"'));
 assert.equal((html.match(/rel="icon"/g)||[]).length,1);
 assert.ok(html.includes('Outfit Of The Deen · Wear Your Values.'));
 assert.ok(html.includes('"publisher":{"@type":"Organization","name":"Outfit Of The Deen"'));
});

import {relatedJournal,type JournalReference} from '../lib/journal';
test('related reading uses explicit overlap and excludes current, future and unrelated articles',()=>{
 const current:JournalReference={slug:'current',title:'Current',topic:'Panduan',product_ids:['p'],published_at:'2026-12-01T00:00:00Z'};
 const item=(slug:string,patch:Partial<JournalReference>={}):JournalReference=>({...current,slug,...patch});
 const rows=[current,item('topic',{product_ids:[]}),item('product',{topic:'Inspirasi'}),item('both'),item('both'),item('future',{published_at:'2026-12-30T00:00:00Z'}),item('unrelated',{topic:'Musiman',product_ids:[]})];
 assert.deepEqual(relatedJournal(current,rows,Date.parse('2026-12-14T00:00:00Z')).map(a=>a.slug),['both','product','topic']);
});

test('Journal canonical path redirect preserves listening parameters without fetching upstream',async()=>{
 const r=await journalResponse(new Request('https://ootd.web.id/journal/panduan-hijab/?dengarkan=1&src=wa'),async()=>{throw Error('unexpected upstream');});
 assert.equal(r.status,301);assert.equal(r.headers.get('location'),'https://ootd.web.id/journal/panduan-hijab?dengarkan=1&src=wa');
});
test('Journal sitemap uses real valid modification dates, deduplicates, and tolerates old fallback',async()=>{
 const items=[{slug:'panduan-hijab',published_at:'2026-01-01T00:00:00Z',updated_at:'2026-01-02T00:00:00Z'},{slug:'panduan-hijab',published_at:'2026-01-01T00:00:00Z',updated_at:'2026-01-02T00:00:00Z'},{slug:'old-fallback'},{slug:'bad-date',updated_at:'9999-01-01T00:00:00Z'}];
 const r=await journalResponse(new Request('https://ootd.web.id/journal/sitemap.xml'),mock(items));const xml=await r.text();
 assert.equal((xml.match(/journal\/panduan-hijab/g)||[]).length,1);assert.match(xml,/<lastmod>2026-01-02T00:00:00.000Z<\/lastmod>/);assert.doesNotMatch(xml,/9999/);assert.match(xml,/old-fallback<\/loc><\/url>/);
});

test('Shop the Journal preserves linked products, deduplicates and displays unknown prices honestly',async()=>{
 const a={id:'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',slug:'hijab',name:'Hijab',price:0,status:'active',product_images:[]},b={...a,id:'cccccccc-cccc-cccc-cccc-cccccccccccc',slug:'dress',name:'Dress',status:'soldout'};
 const fetcher:typeof fetch=async input=>Response.json(String(input).includes('/rest/v1/products')?[a,b]:[{...article,product_ids:[b.id,a.id,a.id]}]);
 const html=await (await journalResponse(new Request('https://ootd.web.id/journal/panduan-hijab'),fetcher)).text();
 assert.match(html,/aria-label="Shop the Journal"/);assert.match(html,/Harga belum tersedia/);assert.equal((html.match(/data-product-slug="hijab"/g)||[]).length,1);assert.ok(html.indexOf('data-product-slug="hijab"')<html.indexOf('data-product-slug="dress"'));
});

test('related reading uses verified category overlap only after product and editorial topic',()=>{
 const current:JournalReference={slug:'current',title:'Current',topic:'Inspirasi',product_ids:['p'],published_at:'2026-12-01T00:00:00Z'};
 const other=(slug:string,product_ids:string[],topic='Panduan'):JournalReference=>({...current,slug,product_ids,topic});
 const categories=new Map([['p','c'],['q','c'],['r','different']]);
 const items=[other('same-category',['q']),other('same-topic',['r'],'Inspirasi'),other('same-product',['p']),other('unrelated',['r']),other('unknown',['unknown'])];
 assert.deepEqual(relatedJournal(current,items,Date.parse('2026-12-15T00:00:00Z'),categories).map(a=>a.slug),['same-product','same-topic','same-category']);
 assert.deepEqual(relatedJournal(current,items,Date.parse('2026-12-15T00:00:00Z')).map(a=>a.slug),['same-product','same-topic']);
});
test('article uses bounded public product batch to find category-related links without adding other products to its picks',async()=>{
 const p={id:'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',slug:'hijab',name:'Hijab',price:10000,status:'active',category_id:'cccccccc-cccc-cccc-cccc-cccccccccccc',product_images:[]};
 const q={...p,id:'dddddddd-dddd-dddd-dddd-dddddddddddd',slug:'pashmina'};
 const current={...article,product_ids:[p.id]};
 const candidate={...article,slug:'inspirasi-pashmina',title:'Inspirasi pashmina',topic:'Inspirasi',product_ids:[q.id]};
 let batches=0;
 const fetcher:typeof fetch=async input=>{const u=new URL(String(input));if(u.pathname.endsWith('/products')){batches++;assert.equal(u.searchParams.get('id'),'in.('+p.id+','+q.id+')');return Response.json([p,q]);}return Response.json(u.searchParams.has('slug')?[current]:[current,candidate]);};
 const r=await journalResponse(new Request('https://ootd.web.id/journal/panduan-hijab'),fetcher);
 const html=await r.text();assert.equal(r.status,200);assert.equal(batches,1);assert.match(html,/href="\/journal\/inspirasi-pashmina"/);assert.doesNotMatch(html,/data-product-slug="pashmina"/);assert.match(html,/data-product-slug="hijab"/);
});
test('saved and search views are noindex while canonical Journal pagination remains discoverable',async()=>{
 for(const q of ['?q=hijab','?disimpan=1']){
  const r=await journalResponse(new Request('https://ootd.web.id/journal'+q),mock([article]));assert.equal(r.status,200);assert.equal(r.headers.get('x-robots-tag'),'noindex, follow');assert.ok((await r.text()).includes('rel="canonical" href="https://ootd.web.id/journal"'));
 }
 const page=await journalResponse(new Request('https://ootd.web.id/journal?page=2'),mock([article]));
 assert.equal(page.headers.get('x-robots-tag'),null);assert.ok((await page.text()).includes('rel="canonical" href="https://ootd.web.id/journal?page=2"'));
 const duplicate=await journalResponse(new Request('https://ootd.web.id/journal?page=1&page=2'),mock([]));assert.equal(duplicate.status,404);
});
