const {chromium}=require('/tmp/ootd-browser/node_modules/playwright');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const code=require('esbuild').buildSync({entryPoints:['cloudflare/worker.ts'],bundle:true,platform:'node',format:'cjs',write:false}).outputFiles[0].text;
const mod={exports:{}};new Function('module','exports',code)(mod,mod.exports);const worker=mod.exports.default;
const root=path.resolve('out/cloudflare'),origin='https://ootd.web.id',studio='https://studio.ootd.web.id';
const env={ADMIN_DEMO_ENABLED:'true',ASSETS:{async fetch(r){const p=path.resolve(root,'.'+new URL(r.url).pathname);
 if(!p.startsWith(root+path.sep)||!fs.existsSync(p)||!fs.statSync(p).isFile())return new Response('Not found',{status:404});
 return new Response(fs.readFileSync(p),{headers:{'Content-Type':p.endsWith('.js')?'text/javascript':p.endsWith('.css')?'text/css':'text/html; charset=utf-8'}});
}}};
(async()=>{const browser=await chromium.launch();try{
 const page=await browser.newPage({viewport:{width:360,height:800}}),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('https://iwpnvfoyjxhgaiegnaza.supabase.co/**',r=>r.abort());
 const serve=async route=>{
  const req=route.request(),r=await worker.fetch(new Request(req.url(),{method:req.method()}),env);
  await route.fulfill({status:r.status,headers:Object.fromEntries(r.headers),body:Buffer.from(await r.arrayBuffer())});
 };
 await page.route(origin+'/**',serve);await page.route(studio+'/**',serve);
 for(const path of ['/adminlogin','/admin','/admin/produk','/admin/theme-init.js','/admin/assets/main-ABC123.js']){
  const res=await page.goto(origin+path);assert.equal(res.status(),404);
  assert.equal(res.headers()['cache-control'],'no-store');
  assert.equal(await page.getByRole('heading',{name:'Masuk admin'}).count(),0);
 }
 const login=await page.goto(studio+'/');assert.equal(login.status(),200);
 assert.match(login.headers()['content-security-policy'],/frame-ancestors 'none'/);
 assert.equal(login.headers()['cache-control'],'no-store');
 await page.getByRole('heading',{name:'Masuk admin'}).waitFor();
 assert.equal(await page.getByLabel('Email',{exact:true}).inputValue(),'');
 assert.equal(await page.getByRole('navigation',{name:'Navigasi admin'}).count(),0);
 await page.waitForURL(studio+'/');
 await page.getByRole('button',{name:'Ganti tema'}).click();assert.equal(await page.locator('html').getAttribute('data-theme'),'dark');
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 assert.deepEqual(errors,[]);
 await page.screenshot({path:'browser-evidence/cloudflare-admin.png',fullPage:true});
 const retired=await page.goto(origin+'/admin-demo');assert.equal(retired.status(),404);
 await page.goto(studio+'/');await page.getByRole('heading',{name:'Masuk admin'}).waitFor();
 for(const host of [origin,studio]){
  const ico=await worker.fetch(new Request(host+'/favicon.ico'),env);assert.equal(ico.status,200);assert.match(ico.headers.get('content-type'),/image\/x-icon/);assert.equal(Buffer.from(await ico.arrayBuffer()).readUInt16LE(2),1);
  const png=await worker.fetch(new Request(host+'/favicon-48.png'),env);assert.equal(png.status,200);assert.equal(Buffer.from(await png.arrayBuffer()).readUInt32BE(16),48);
 }
 const studioRes=await page.goto(studio+'/');assert.equal(studioRes.status(),200);
 assert.equal(studioRes.headers()['x-robots-tag'],'noindex, nofollow');
 await page.getByRole('heading',{name:'Masuk admin'}).waitFor();await page.waitForURL(studio+'/');
 assert.equal(await page.locator('link[rel=icon][type="image/svg+xml"]').getAttribute('href'),'/favicon.svg');
 assert.equal(await page.getByRole('alert').count(),0);
 assert.equal(await page.getByRole('link',{name:'← Etalase'}).getAttribute('href'),origin+'/');
 assert.deepEqual(errors,[]);
 console.log('PASS Cloudflare worker fixture: online login shell, CSP, no-store, direct navigation, theme and anonymous gate');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
