import {test} from 'node:test';
import assert from 'node:assert/strict';
import worker from '../cloudflare/worker';
import {allowedAdminOrigin} from '../admin-client/auth';
const requests:string[]=[];
const env={ASSETS:{fetch:async(r:Request)=>{requests.push(new URL(r.url).pathname);return new Response('asset',{headers:{'Content-Type':'text/html'}});}}};
test('worker serves distinct public and admin shells, no shared HTML cache',async()=>{
 for(const [url,path] of [['/','/index.html'],['/adminlogin','/admin/index.html'],['/admin','/admin/index.html'],['/admin/produk','/admin/index.html']]){
  const r=await worker.fetch(new Request('https://ootd.web.id'+url),env);
  assert.equal(r.status,200);assert.equal(requests.at(-1),path);assert.equal(r.headers.get('cache-control'),'no-store');
  assert.match(r.headers.get('content-security-policy')??'',/frame-ancestors 'none'/);
  if(url.startsWith('/admin')){assert.equal(r.headers.get('x-robots-tag'),'noindex, nofollow');assert.ok(!r.headers.get('content-security-policy')?.includes('unsafe-inline'));}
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
 const r=await worker.fetch(new Request('https://ootd.web.id/admin/assets/main-ABC123.js'),env);assert.match(r.headers.get('cache-control')??'',/immutable/);
});
test('online admin accepts only explicitly approved HTTPS origins',()=>{
 assert.equal(allowedAdminOrigin('https://ootd.web.id',true),true);
 assert.equal(allowedAdminOrigin('https://ootd.ootd-web-id.workers.dev',true),true);
 for(const origin of ['http://ootd.web.id','https://www.ootd.web.id','https://ootd.web.id.evil.invalid','http://127.0.0.1:4173'])assert.equal(allowedAdminOrigin(origin,true),false);
 assert.equal(allowedAdminOrigin('http://127.0.0.1:4173',false),true);
});

test('demo is isolated, noindexed and fails closed when disabled',async()=>{
 const url='https://ootd.web.id/admin-demo';
 for(const disabled of [undefined,'false'])assert.equal((await worker.fetch(new Request(url),{...env,ADMIN_DEMO_ENABLED:disabled})).status,404);
 const enabled={...env,ADMIN_DEMO_ENABLED:'true'};
 const r=await worker.fetch(new Request(url),enabled);assert.equal(r.status,200);assert.equal(requests.at(-1),'/admin-demo/index.html');assert.equal(r.headers.get('cache-control'),'no-store');assert.equal(r.headers.get('x-robots-tag'),'noindex, nofollow');assert.match(r.headers.get('content-security-policy')??'',/connect-src 'none'/);assert.ok(!r.headers.get('content-security-policy')?.includes('supabase.co'));
 assert.equal((await worker.fetch(new Request(url+'/assets/main-ABC.js'),env)).status,404);
 assert.equal((await worker.fetch(new Request(url+'/assets/main-ABC.js'),enabled)).status,200);
 assert.equal((await worker.fetch(new Request(url,{method:'POST'}),enabled)).status,405);
});
