import {test} from 'node:test';
import assert from 'node:assert/strict';
import worker from '../cloudflare/worker';
import {allowedAdminOrigin} from '../admin-client/auth';
const requests:string[]=[];
const env={ASSETS:{fetch:async(r:Request)=>{requests.push(new URL(r.url).pathname);return new Response('asset',{headers:{'Content-Type':'text/html'}});}}};
test('worker serves distinct public and admin shells, no shared HTML cache',async()=>{
 for(const [url,path] of [['https://ootd.web.id/','/index.html'],['https://studio.ootd.web.id/','/admin/index.html']]){
  const original=globalThis.fetch;let r:Response;try{globalThis.fetch=async()=>Response.json([]);r=await worker.fetch(new Request(url),env);}finally{globalThis.fetch=original;}
  assert.equal(r.status,200);assert.equal(requests.at(-1),path);assert.equal(r.headers.get('cache-control'),'no-store, no-transform');
  assert.match(r.headers.get('content-security-policy')??'',/frame-ancestors 'none'/);
  assert.match(r.headers.get('content-security-policy')??'',/manifest-src 'self'/);
  if(url.startsWith('https://studio.')){assert.equal(r.headers.get('x-robots-tag'),'noindex, nofollow');assert.ok(!r.headers.get('content-security-policy')?.includes('unsafe-inline'));}
 }
});
test('www redirect preserves path and query without an external redirect target',async()=>{
 const r=await worker.fetch(new Request('https://www.ootd.web.id/adminlogin?src=test'),env);
 assert.equal(r.status,301);assert.equal(r.headers.get('location'),'https://ootd.web.id/adminlogin?src=test');
});
test('unknown routes and methods fail closed, only hashed assets are cached',async()=>{
 for(const path of ['/unknown','/admin/private','/admin/server.cjs','/api/kunjungan','/config/public-project.json']){
  const r=await worker.fetch(new Request('https://ootd.web.id'+path),env);assert.equal(r.status,404);
 }
 assert.equal((await worker.fetch(new Request('https://ootd.web.id/',{method:'POST'}),env)).status,405);
 assert.equal((await worker.fetch(new Request('https://untrusted.invalid/'),env)).status,404);
 const r=await worker.fetch(new Request('https://studio.ootd.web.id/admin/assets/main-ABC123.js'),env);assert.match(r.headers.get('cache-control')??'',/immutable/);
});
test('online admin accepts only explicitly approved HTTPS origins',()=>{
 assert.equal(allowedAdminOrigin('https://studio.ootd.web.id',true),true);
 assert.equal(allowedAdminOrigin('https://ootd.web.id',true),false);
 assert.equal(allowedAdminOrigin('https://ootd.ootd-web-id.workers.dev',true),false);
 for(const origin of ['http://ootd.web.id','http://studio.ootd.web.id','https://studio.ootd.web.id.evil.invalid','https://www.ootd.web.id','https://ootd.web.id.evil.invalid','http://127.0.0.1:4173'])assert.equal(allowedAdminOrigin(origin,true),false);
 assert.equal(allowedAdminOrigin('http://127.0.0.1:4173',false),true);
});

test('retired demo route returns 404',async()=>{
 const response=await worker.fetch(new Request('https://ootd.web.id/admin-demo'),env);
 assert.equal(response.status,404);
});


test('studio root serves only admin shell with private noindex headers',async()=>{
 const origin='https://studio.ootd.web.id';
 const r=await worker.fetch(new Request(origin+'/'),env);
 assert.equal(r.status,200);assert.equal(requests.at(-1),'/admin/index.html');
 assert.equal(r.headers.get('cache-control'),'no-store, no-transform');assert.equal(r.headers.get('x-robots-tag'),'noindex, nofollow');
 assert.ok(!r.headers.get('content-security-policy')?.includes('unsafe-inline'));
 assert.match(await (await worker.fetch(new Request(origin+'/robots.txt'),env)).text(),/Disallow: \//);
 assert.equal((await worker.fetch(new Request(origin+'/assets/main-ABC123.js'),env)).status,404);
 assert.equal((await worker.fetch(new Request(origin+'/admin/assets/main-ABC123.js'),env)).status,200);
 assert.equal((await worker.fetch(new Request(origin+'/theme-init.js'),env)).status,404);
});

test('public and studio serve separate approved icon assets with correct MIME and bounded cache',async()=>{
 for(const host of ['ootd.web.id','studio.ootd.web.id']){
  for(const [path,type] of [['/favicon.svg','image/svg+xml'],['/favicon.ico','image/x-icon'],['/favicon-48.png','image/png'],['/favicon-96.png','image/png'],['/apple-touch-icon.png','image/png'],['/app-icon-192.png','image/png'],['/app-icon-512.png','image/png'],['/icon-maskable-512.png','image/png'],['/brand-logo.png','image/png'],['/brand-social.png','image/png'],['/manifest.webmanifest','application/manifest+json']]){
   const r=await worker.fetch(new Request('https://'+host+path),env);
   assert.equal(r.status,200);assert.equal(requests.at(-1),(host.startsWith('studio.')?'/admin':'')+path);assert.equal(r.headers.get('content-type'),type);
   assert.equal(r.headers.get('cache-control'),path==='/manifest.webmanifest'?'no-cache, must-revalidate':'public, max-age=3600, must-revalidate');
   if(host.startsWith('studio.'))assert.equal(r.headers.get('x-robots-tag'),'noindex, nofollow');
  }
 }
});

test('all public and workers.dev administrator entry points and assets return 404 without serving admin code',async()=>{
 for(const host of ['ootd.web.id','ootd.ootd-web-id.workers.dev']){
  for(const route of ['/adminlogin','/adminlogin/','/admin','/admin/','/admin/produk','/admin/index.html','/admin/theme-init.js','/admin/assets/main-ABC123.js','/admin/favicon.svg','/admin/manifest.webmanifest','/admin/app-icon-512.png','/admin-demo']){
   const before=requests.length;
   const r=await worker.fetch(new Request('https://'+host+route),env);
   assert.equal(r.status,404,host+route);assert.equal(requests.length,before);
   assert.equal(r.headers.get('cache-control'),'no-store');
  }
 }
});

import {publicMetadata,sitemap} from '../cloudflare/seo';
test('production metadata removes preview noindex and protects filter URLs',async()=>{
 const html=()=>new Response('<html><head><meta name="robots" content="noindex,nofollow"><title>Preview</title></head><body></body></html>');
 const root=await publicMetadata(html(),new URL('https://ootd.web.id/'),'GET');assert.match(await root.text(),/content="index,follow"/);
 const filtered=await publicMetadata(html(),new URL('https://ootd.web.id/?q=shirt'),'GET');assert.equal(filtered.headers.get('x-robots-tag'),'noindex, follow');
 const fake=(async()=>new Response(JSON.stringify([{slug:'baju',name:'A < B',note:'Fashion',product_images:[]}])) ) as typeof fetch;
 const detail=await publicMetadata(html(),new URL('https://ootd.web.id/?produk=baju'),'GET',fake);assert.match(await detail.text(),/A &lt; B/);
 const map=await sitemap(fake);assert.equal(map.status,200);assert.ok((await map.text()).includes('https://ootd.web.id/?produk=baju'));
 assert.ok((await (await worker.fetch(new Request('https://ootd.web.id/robots.txt'),env)).text()).includes('Sitemap: https://ootd.web.id/sitemap.xml'));
 const preview=await worker.fetch(new Request('https://ootd.ootd-web-id.workers.dev/'),env);assert.equal(preview.headers.get('x-robots-tag'),'noindex, nofollow');
 const old=await worker.fetch(new Request('https://ootd.web.id/produk/baju?src=wa'),env);assert.equal(old.status,301);assert.match(old.headers.get('location')??'',/produk=baju/);
});

import {upstreamFetch} from '../cloudflare/upstream';
test('native fetch wrapper keeps the Workers receiver and accepts string URLs',async()=>{
 const original=globalThis.fetch;
 try{globalThis.fetch=async function(this:typeof globalThis,input:RequestInfo|URL){assert.equal(this,globalThis);assert.equal(typeof input,'string');return Response.json([]);};
 assert.equal((await upstreamFetch('https://example.invalid')).status,200);
 }finally{globalThis.fetch=original;}
});
test('sitemap retries transient upstream failures, caches only successful public XML and fails closed',async()=>{
 let calls=0,stored:Response|undefined;
 const fetcher:typeof fetch=async(input,init)=>{calls++;assert.equal(typeof input,'string');const url=new URL(String(input));if(calls===1){assert.equal(url.searchParams.get('select'),'slug,product_images(id,position),categories!inner(slug,is_visible)');assert.equal(url.searchParams.get('status'),'in.(active,soldout)');}else{assert.ok(url.pathname.endsWith('/seo/sitemap'));assert.equal(url.searchParams.get('offset'),'0');}assert.ok(new Headers(init?.headers).get('apikey')?.startsWith('sb_publishable_'));if(calls===1)return new Response(null,{status:503});return Response.json([{slug:'valid-product'},{slug:'<bad>'},{slug:'valid-product'}]);};
 const cache={match:async()=>stored?.clone(),put:async(_key:RequestInfo|URL,res:Response)=>{stored=res.clone();}};
 const map=await sitemap(fetcher,cache);assert.equal(map.status,200);assert.equal(calls,2);const xml=await map.text();assert.equal(xml.split('produk=valid-product').length,2);assert.ok(!xml.includes('<bad>'));
 assert.equal((await sitemap(fetcher,cache)).status,200);assert.equal(calls,2);
 let failedCalls=0;const fail:typeof fetch=async()=>{failedCalls++;return new Response(null,{status:503});};const unavailable=await sitemap(fail);assert.equal(unavailable.status,503);assert.equal(failedCalls,2);assert.equal(unavailable.headers.get('retry-after'),'300');
});

import {sitemapSnapshot} from '../cloudflare/seo';
test('only a fresh valid build snapshot can serve as sitemap fallback',async()=>{
 const now=Date.now(),xml='<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"></urlset>';
 const fresh=await sitemapSnapshot(Response.json({generated_at:now,xml}),now);assert.equal(fresh?.status,200);assert.equal(fresh?.headers.get('x-ootd-sitemap-source'),'build-snapshot');
 assert.equal(await sitemapSnapshot(Response.json({generated_at:now-86400001,xml}),now),null);assert.equal(await sitemapSnapshot(Response.json({generated_at:now,xml:'bad'}),now),null);
});

test('unavailable SEO metadata returns retryable 503 rather than a false noindex',async()=>{const offline:typeof fetch=async()=>new Response(null,{status:503});const page=await publicMetadata(new Response('<html><head><title>Preview</title></head><body><div id="root"></div></body></html>'),new URL('https://ootd.web.id/?produk=baju'),'GET',offline);assert.equal(page.status,503);assert.equal(page.headers.get('x-robots-tag'),null);assert.equal(page.headers.get('retry-after'),'300');assert.equal(page.headers.get('x-ootd-metadata-status'),'unavailable');assert.match(await page.text(),/id="root"/);});

test('SEO subrequests use Worker-compatible manual redirect mode and reject redirect responses',async()=>{let calls=0;const redirect:typeof fetch=async(_input,init)=>{calls++;assert.equal(init?.redirect,'manual');return new Response(null,{status:302,headers:{location:'https://untrusted.example/'}});};const response=await sitemap(redirect);assert.equal(response.status,503);assert.equal(calls,2);});

test('legacy public links use only canonical same-site query routes',async()=>{
 for(const [route,key] of [['/produk/baju','produk'],['/kategori/atasan','kategori'],['/outfit/set-uji','outfit']]){
  const r=await worker.fetch(new Request('https://ootd.web.id'+route+'?src=wa&halaman=kontak'),env);
  assert.equal(r.status,301);const u=new URL(r.headers.get('location')!);assert.equal(u.origin,'https://ootd.web.id');assert.equal(u.pathname,'/');assert.equal(u.searchParams.get('src'),'wa');assert.equal(u.searchParams.has('halaman'),false);assert.equal(u.searchParams.get(key),route.split('/').at(-1));
 }
});

test('OAuth callback is a private Studio-only no-store/no-referrer shell',async()=>{const r=await worker.fetch(new Request('https://studio.ootd.web.id/integrasi/oauth/callback?code=fixture&state=fixture'),env);assert.equal(r.status,200);assert.equal(requests.at(-1),'/admin/index.html');assert.equal(r.headers.get('referrer-policy'),'no-referrer');assert.equal(r.headers.get('cache-control'),'no-store, no-transform');assert.equal(r.headers.get('x-robots-tag'),'noindex, nofollow');assert.equal((await worker.fetch(new Request('https://ootd.web.id/integrasi/oauth/callback?code=fixture'),env)).status,404);});

test('legacy index.html redirects to the same canonical query route',async()=>{
 const r=await worker.fetch(new Request('https://ootd.web.id/index.html?produk=baju&src=wa'),{ASSETS:{fetch:async()=>{throw Error('no asset lookup');}}});
 assert.equal(r.status,301);assert.equal(r.headers.get('location'),'https://ootd.web.id/?produk=baju&src=wa');
});
