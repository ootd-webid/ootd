import test from 'node:test';
import assert from 'node:assert/strict';
import {thumbnail} from '../cloudflare/thumbnail';
import config from '../config/public-project.json';
test('thumbnail caches public WebP only, with bounded TTL and no signed URL exposure',async()=>{
 const id='33333333-3333-4333-8333-333333333333',request=new Request('https://ootd.web.id/thumb/'+id);
 let calls=0,stored:Response|undefined;
 const cache={match:async()=>stored?.clone(),put:async(_key:RequestInfo|URL,res:Response)=>{stored=res.clone();}};
 const fetcher:typeof fetch=async(input)=>{calls++;const url=String(input);
  if(url.includes('/functions/v1/'))return Response.json({url:config.url+'/storage/v1/object/sign/fashion-images/'+id+'-360.webp?token=x',expires_in:300});
  return new Response(new Uint8Array([82,73,70,70]),{headers:{'Content-Type':'image/webp'}});
 };
 const first=await thumbnail(request,id,undefined,cache,fetcher);assert.equal(first.status,200);assert.equal(calls,2);assert.match(first.headers.get('cache-control')||'',/max-age=30/);
 assert.equal(first.headers.has('x-ootd-cached-at'),false);assert.equal(first.headers.has('location'),false);
 const again=await thumbnail(request,id,undefined,cache,fetcher);assert.equal(again.status,200);assert.equal(calls,2);
 const expired=new Headers(stored!.headers);expired.set('x-ootd-cached-at',String(Date.now()-61000));stored=new Response(new Uint8Array([82,73,70,70]),{headers:expired});
 const renewed=await thumbnail(request,id,undefined,cache,fetcher);assert.equal(renewed.status,200);assert.equal(calls,4);
 const bad=await thumbnail(request,'bad',undefined,cache,fetcher);assert.equal(bad.status,404);
});

test('thumbnail rejects upstream redirects without following an untrusted destination',async()=>{const id='33333333-3333-4333-8333-333333333333';let calls=0;const fetcher:typeof fetch=async(_input,init)=>{calls++;assert.equal(init?.redirect,'manual');return new Response(null,{status:302,headers:{location:'https://untrusted.example/'}});};const response=await thumbnail(new Request('https://ootd.web.id/thumb/'+id),id,undefined,undefined,fetcher);assert.equal(response.status,503);assert.equal(calls,1);});

test('thumbnail rejects oversized chunked WebP and normalizes UUID case',async()=>{const id='AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAAA',normalized=id.toLowerCase();let cancelled=false,puts=0;const fetcher:typeof fetch=async(input)=>{if(String(input).includes('/functions/v1/')){assert.ok(String(input).includes(normalized));return Response.json({url:config.url+'/storage/v1/object/sign/fashion-images/'+normalized+'-360.webp?token=x',expires_in:300});}return new Response(new ReadableStream<Uint8Array>({pull(c){c.enqueue(new Uint8Array(300*1024));},cancel(){cancelled=true;}}),{headers:{'Content-Type':'image/webp'}});};const cache={match:async()=>undefined,put:async()=>{puts++;}};const result=await thumbnail(new Request('https://ootd.web.id/thumb/'+id),id,undefined,cache,fetcher);assert.equal(result.status,503);assert.equal(cancelled,true);assert.equal(puts,0);});
