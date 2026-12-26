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
 const first=await thumbnail(request,id,undefined,cache,fetcher);assert.equal(first.status,200);assert.equal(calls,2);assert.match(first.headers.get('cache-control')||'',/max-age=3600/);
 assert.equal(first.headers.has('x-ootd-cached-at'),false);assert.equal(first.headers.has('location'),false);
 const again=await thumbnail(request,id,undefined,cache,fetcher);assert.equal(again.status,200);assert.equal(calls,2);
 const expired=new Headers(stored!.headers);expired.set('x-ootd-cached-at',String(Date.now()-301000));stored=new Response(new Uint8Array([82,73,70,70]),{headers:expired});
 const renewed=await thumbnail(request,id,undefined,cache,fetcher);assert.equal(renewed.status,200);assert.equal(calls,4);
 const bad=await thumbnail(request,'bad',undefined,cache,fetcher);assert.equal(bad.status,404);
});

test('thumbnail rejects upstream redirects without following an untrusted destination',async()=>{const id='33333333-3333-4333-8333-333333333333';let calls=0;const fetcher:typeof fetch=async(_input,init)=>{calls++;assert.equal(init?.redirect,'manual');return new Response(null,{status:302,headers:{location:'https://untrusted.example/'}});};const response=await thumbnail(new Request('https://ootd.web.id/thumb/'+id),id,undefined,undefined,fetcher);assert.equal(response.status,503);assert.equal(calls,1);});

test('thumbnail rejects oversized chunked WebP and normalizes UUID case',async()=>{const id='AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAAA',normalized=id.toLowerCase();let cancelled=false,puts=0;const fetcher:typeof fetch=async(input)=>{if(String(input).includes('/functions/v1/')){assert.ok(String(input).includes(normalized));return Response.json({url:config.url+'/storage/v1/object/sign/fashion-images/'+normalized+'-360.webp?token=x',expires_in:300});}return new Response(new ReadableStream<Uint8Array>({pull(c){c.enqueue(new Uint8Array(300*1024));},cancel(){cancelled=true;}}),{headers:{'Content-Type':'image/webp'}});};const cache={match:async()=>undefined,put:async()=>{puts++;}};const result=await thumbnail(new Request('https://ootd.web.id/thumb/'+id),id,undefined,cache,fetcher);assert.equal(result.status,503);assert.equal(cancelled,true);assert.equal(puts,0);});

test('full photo cache requests 1080 WebP separately from small thumbnails',async()=>{
 const id='33333333-3333-4333-8333-333333333333',stored=new Map<string,Response>(),requests:string[]=[];
 const cache={match:async(key:RequestInfo|URL)=>stored.get((key as Request).url)?.clone(),put:async(key:RequestInfo|URL,res:Response)=>{stored.set((key as Request).url,res.clone());}};
 const fetcher:typeof fetch=async(input)=>{const url=String(input);requests.push(url);if(url.includes('/functions/v1/'))return Response.json({url:config.url+'/storage/v1/object/sign/fashion-images/'+id+(url.includes('size=small')?'-360.webp':'-1080.webp')+'?token=x',expires_in:300});return new Response(new Uint8Array(600*1024),{headers:{'Content-Type':'image/webp'}});};
 const large=new Request('https://ootd.web.id/thumb/'+id+'?size=full');
 assert.equal((await thumbnail(large,id,undefined,cache,fetcher)).status,200);
 assert.ok(requests[0].endsWith('/foto/'+id));assert.ok(requests[1].includes('-1080.webp'));
 assert.equal((await thumbnail(large,id,undefined,cache,fetcher)).status,200);assert.equal(requests.length,2);
 const small=new Request('https://ootd.web.id/thumb/'+id);
 assert.equal((await thumbnail(small,id,undefined,cache,fetcher)).status,503);assert.equal(requests.length,4);
 assert.equal((await thumbnail(new Request(large.url+'&other=1'),id,undefined,cache,fetcher)).status,404);
});

test('conditional thumbnail requests reuse bytes without extending visibility TTL',async()=>{
 const id='33333333-3333-4333-8333-333333333333',url='https://ootd.web.id/thumb/'+id;
 let stored:Response|undefined,calls=0,visible=true,bytes=new Uint8Array([1,2,3]);
 const cache={match:async()=>stored?.clone(),put:async(_key:RequestInfo|URL,res:Response)=>{stored=res.clone();}};
 const fetcher:typeof fetch=async(input)=>{calls++;if(String(input).includes('/functions/v1/'))return visible?Response.json({url:config.url+'/storage/v1/object/sign/fashion-images/'+id+'-360.webp?token=x',expires_in:300}):new Response(null,{status:404});return new Response(bytes,{headers:{'Content-Type':'image/webp'}});};
 const first=await thumbnail(new Request(url),id,undefined,cache,fetcher);const etag=first.headers.get('etag')!;assert.match(etag,/^"[a-f0-9]{64}"$/);assert.deepEqual(new Uint8Array(await first.arrayBuffer()),bytes);assert.equal(calls,2);
 for(const value of [etag,'W/'+etag,'"other", W/'+etag,'*']){const r=await thumbnail(new Request(url,{headers:{'If-None-Match':value}}),id,undefined,cache,fetcher);assert.equal(r.status,304);assert.equal(r.headers.get('etag'),etag);assert.equal(await r.text(),'');assert.equal(r.headers.has('x-ootd-cached-at'),false);}
 const head=await thumbnail(new Request(url,{method:'HEAD'}),id,undefined,cache,fetcher);assert.equal(head.status,200);assert.equal(await head.text(),'');assert.equal(calls,2);
 const expire=()=>{const headers=new Headers(stored!.headers);headers.set('x-ootd-cached-at',String(Date.now()-301000));stored=new Response(new Uint8Array([1,2,3]),{headers});};
 expire();bytes=new Uint8Array([4,5,6]);const changed=await thumbnail(new Request(url,{headers:{'If-None-Match':etag}}),id,undefined,cache,fetcher);assert.equal(changed.status,200);assert.notEqual(changed.headers.get('etag'),etag);assert.equal(calls,4);
 expire();visible=false;const deleted=await thumbnail(new Request(url,{headers:{'If-None-Match':etag}}),id,undefined,cache,fetcher);assert.equal(deleted.status,404);assert.equal(deleted.headers.get('cache-control'),'no-store');assert.equal(calls,5);
});
