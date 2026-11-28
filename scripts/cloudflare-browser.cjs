const {chromium}=require('/tmp/ootd-browser/node_modules/playwright');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const code=require('esbuild').buildSync({entryPoints:['cloudflare/worker.ts'],bundle:true,platform:'node',format:'cjs',write:false}).outputFiles[0].text;
const mod={exports:{}};new Function('module','exports',code)(mod,mod.exports);const worker=mod.exports.default;
const root=path.resolve('out/cloudflare'),origin='https://ootd.web.id';
const env={ADMIN_DEMO_ENABLED:'true',ASSETS:{async fetch(r){const p=path.resolve(root,'.'+new URL(r.url).pathname);
 if(!p.startsWith(root+path.sep)||!fs.existsSync(p)||!fs.statSync(p).isFile())return new Response('Not found',{status:404});
 return new Response(fs.readFileSync(p),{headers:{'Content-Type':p.endsWith('.js')?'text/javascript':p.endsWith('.css')?'text/css':'text/html; charset=utf-8'}});
}}};
(async()=>{const browser=await chromium.launch();try{
 const page=await browser.newPage({viewport:{width:360,height:800}}),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('https://iwpnvfoyjxhgaiegnaza.supabase.co/**',r=>r.abort());
 await page.route(origin+'/**',async route=>{
  const req=route.request(),r=await worker.fetch(new Request(req.url(),{method:req.method()}),env);
  await route.fulfill({status:r.status,headers:Object.fromEntries(r.headers),body:Buffer.from(await r.arrayBuffer())});
 });
 for(const path of ['/adminlogin','/admin','/admin/produk']){
  const res=await page.goto(origin+path);
  assert.match(res.headers()['content-security-policy'],/frame-ancestors 'none'/);
  assert.equal(res.headers()['cache-control'],'no-store');
  await page.getByRole('heading',{name:'Masuk admin'}).waitFor();
  assert.equal(await page.getByLabel('Email',{exact:true}).inputValue(),'');
  assert.equal(await page.getByRole('navigation',{name:'Navigasi admin'}).count(),0);
  await page.waitForURL(origin+'/adminlogin');
 }
 await page.getByRole('button',{name:'Ganti tema'}).click();assert.equal(await page.locator('html').getAttribute('data-theme'),'dark');
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 assert.deepEqual(errors,[]);
 await page.screenshot({path:'browser-evidence/cloudflare-admin.png',fullPage:true});
 const network=[];page.on('request',r=>{if(!r.url().startsWith(origin+'/')&&!r.url().startsWith('blob:')&&!r.url().startsWith('data:'))network.push(r.url());});
 const demo=await page.goto(origin+'/admin-demo');assert.match(demo.headers()['content-security-policy'],/connect-src 'none'/);
 await page.getByRole('heading',{name:'Ringkasan',exact:true}).waitFor();
 await page.getByRole('heading',{name:'Produk terbaru'}).waitFor();await page.getByRole('button',{name:'Tambah produk'}).click();await page.getByRole('heading',{name:'Tambah produk'}).waitFor();await page.getByRole('button',{name:'Ringkasan',exact:true}).click();
 await page.getByRole('button',{name:'Produk',exact:true}).click();await page.getByText('Kemeja linen krem',{exact:true}).waitFor();
 await page.getByRole('button',{name:'Edit',exact:true}).first().click();await page.getByRole('heading',{name:'Edit produk'}).waitFor();await page.getByLabel('Nama produk',{exact:true}).fill('Contoh revisi UI');await page.getByRole('heading',{name:'Contoh revisi UI',exact:true}).waitFor();await page.getByRole('button',{name:'Simpan perubahan'}).click();await page.getByRole('status').filter({hasText:'Produk disimpan.'}).waitFor();
 await page.getByRole('button',{name:'Outfit set',exact:true}).click();await page.getByText('Everyday minimal',{exact:true}).waitFor();
 await page.getByRole('button',{name:'Kategori',exact:true}).click();await page.getByText('Atasan · Tayang',{exact:true}).waitFor();
 await page.getByRole('button',{name:'Pengaturan',exact:true}).click();await page.getByLabel('Login simulasi',{exact:true}).check();await page.getByLabel('Verifikasi dua langkah simulasi').check();await page.getByRole('button',{name:'Uji alur masuk'}).click();await page.getByRole('heading',{name:'Masuk demo'}).waitFor();await page.getByRole('button',{name:'Masuk sebagai pengguna demo'}).click();await page.getByRole('heading',{name:'Verifikasi demo'}).waitFor();await page.getByRole('button',{name:'Simulasikan verifikasi berhasil'}).click();await page.getByRole('heading',{name:'Ringkasan',exact:true}).waitFor();
 assert.deepEqual(network,[]);assert.deepEqual(errors,[]);await page.screenshot({path:'browser-evidence/cloudflare-demo.png',fullPage:true});
 await page.goto(origin+'/admin');await page.getByRole('heading',{name:'Masuk admin'}).waitFor();
 console.log('PASS Cloudflare worker fixture: online login shell, CSP, no-store, direct navigation, theme and anonymous gate');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
