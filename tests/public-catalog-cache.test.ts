import test from 'node:test';
import assert from 'node:assert/strict';
import {catalog} from '../cloudflare/catalog';
const site='https://ootd.web.id/api/catalog';
test('edge catalog caches only bounded public projections and does not expose cache internals',async()=>{
 const cacheEntries=new Map<string,Response>();let calls=0,name='Judul Lama';
 const cache={match:async(key:RequestInfo|URL)=>cacheEntries.get((key as Request).url)?.clone(),put:async(key:RequestInfo|URL,value:Response)=>{cacheEntries.set((key as Request).url,value.clone());}};
 const fetcher:typeof fetch=async(input,init)=>{calls++;const u=new URL(String(input));assert.equal(init?.redirect,'manual');assert.ok(!new Headers(init?.headers).has('authorization'));
  if(u.pathname.endsWith('/categories'))return Response.json([{id:'visible'}]);
  if(u.pathname.endsWith('/settings'))return Response.json([]);
  assert.equal(u.searchParams.get('status'),'in.(active,soldout)');
  assert.ok(!u.searchParams.get('select')?.includes('affiliate_url'));
  return Response.json([{id:'ok',category_id:'visible',status:'active',name},{id:'hidden',category_id:'hidden',status:'active'},{id:'draft',category_id:'visible',status:'draft'}]);
 };
 const r=await catalog(new Request(site),undefined,cache,fetcher);
 assert.equal(r.status,200);assert.equal(r.headers.get('cache-control'),'no-store');assert.equal(r.headers.has('x-ootd-cached-at'),false);
 assert.deepEqual((await r.json()).products.map((p:{id:string})=>p.id),['ok']);assert.equal(calls,3);
 assert.equal((await catalog(new Request(site),undefined,cache,fetcher)).status,200);assert.equal(calls,3);
 const head=await catalog(new Request(site,{method:'HEAD'}),undefined,cache,fetcher);assert.equal(await head.text(),'');assert.equal(calls,3);
 name='Judul Terbaru';
 const expired=cacheEntries.get(site)!;const headers=new Headers(expired.headers);headers.set('x-ootd-cached-at',String(Date.now()-31000));cacheEntries.set(site,new Response(expired.body,{headers}));
 const refreshed=await catalog(new Request(site),undefined,cache,fetcher);
 assert.equal(refreshed.status,200);assert.equal(calls,6);assert.equal((await refreshed.json()).products[0].name,'Judul Terbaru');
 for(const path of ['?slug=x&slug=y','?select=*','?slug=../private','?slug='])assert.equal((await catalog(new Request(site+path),undefined,cache,fetcher)).status,400);
 assert.equal(calls,6);
});
test('edge catalog returns no-store failure instead of stale data on upstream failure',async()=>{
 const fetcher:typeof fetch=async()=>new Response(null,{status:503});
 let puts=0;const cache={match:async()=>undefined,put:async()=>{puts++;}};
 const r=await catalog(new Request(site),undefined,cache,fetcher);assert.equal(r.status,503);assert.equal(r.headers.get('cache-control'),'no-store');assert.equal(puts,0);
});
test('detail lookup is scoped to one slug',async()=>{
 const fetcher:typeof fetch=async(input)=>{const u=new URL(String(input));if(u.pathname.endsWith('/categories'))return Response.json([{id:'visible'}]);
 assert.equal(u.pathname.endsWith('/products'),true);assert.equal(u.searchParams.get('slug'),'eq.produk-uji');assert.equal(u.searchParams.get('limit'),'1');return Response.json([{id:'ok',category_id:'visible',status:'active'}]);};
 const r=await catalog(new Request(site+'?slug=produk-uji'),undefined,undefined,fetcher);assert.equal(r.status,200);assert.equal((await r.json()).products.length,1);
});

test('category cache uses visible category ID, bounded projection and separate key',async()=>{
 const id='11111111-1111-4111-8111-111111111111';let productCalls=0;
 const fetcher:typeof fetch=async input=>{const u=new URL(String(input));if(u.pathname.endsWith('/categories'))return Response.json([{id,slug:'hijab'}]);if(u.pathname.endsWith('/settings'))return Response.json([]);productCalls++;assert.equal(u.searchParams.get('category_id'),'eq.'+id);assert.equal(u.searchParams.get('limit'),'24');return Response.json([{id:'ok',category_id:id,status:'active'},{id:'wrong',category_id:'other',status:'active'}]);};
 const r=await catalog(new Request(site+'?category=hijab'),undefined,undefined,fetcher);assert.equal(r.status,200);assert.deepEqual((await r.json()).products.map((p:{id:string})=>p.id),['ok']);
 const missing=await catalog(new Request(site+'?category=missing'),undefined,undefined,fetcher);assert.deepEqual((await missing.json()).products,[]);assert.equal(productCalls,1);
 assert.equal((await catalog(new Request(site+'?category=hijab&slug=x'),undefined,undefined,fetcher)).status,400);
});
