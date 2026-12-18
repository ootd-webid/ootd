const {chromium}=require('/tmp/ootd-browser/node_modules/playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const http=require('node:http');
const root=path.resolve('out/static-preview');
const server=http.createServer((req,res)=>{
  const p=path.resolve(root,'.'+new URL(req.url,'http://localhost').pathname);
  const file=p===root?path.join(root,'index.html'):p;
  if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html; charset=utf-8');
  fs.createReadStream(file).pipe(res);
});
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const browser=await chromium.launch();
 try{
  const origin='http://127.0.0.1:'+server.address().port;
  const page=await browser.newPage({viewport:{width:360,height:800}});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(origin);
  assert.equal(await page.locator('link[rel=icon]').count(),1,'public site advertises one canonical PNG favicon');
  const preloads=await page.locator('link[rel=modulepreload]').evaluateAll(links=>links.map(link=>link.href));
  assert.ok(preloads.length>0,'static dependency chunks should be discoverable from HTML');
  assert.equal(new Set(preloads).size,preloads.length,'no duplicate module preloads');
  for(const url of preloads){assert.ok(url.startsWith(origin+'/assets/chunk-'));assert.equal((await page.request.get(url)).status(),200);}
  assert.equal((await page.request.get(origin+'/favicon.ico')).status(),200);
  assert.equal(await page.locator('link[rel=icon][sizes="96x96"]').getAttribute('href'),'./favicon-96.png');
  const googleIcon=await page.request.get(origin+'/favicon-96.png');assert.equal(googleIcon.status(),200);const iconBytes=await googleIcon.body();assert.equal(iconBytes.readUInt32BE(16),96);assert.equal(iconBytes.readUInt32BE(20),96);
  assert.equal(await page.locator('link[rel=manifest]').getAttribute('href'),'./manifest.webmanifest');
  const manifestResponse=await page.request.get(origin+'/manifest.webmanifest');assert.equal(manifestResponse.status(),200);
  const manifest=await manifestResponse.json();assert.equal(manifest.short_name,'OOTD');
  for(const size of [192,512]){const icon=manifest.icons.find(i=>i.sizes===size+'x'+size);assert.ok(icon);const result=await page.request.get(origin+'/'+icon.src);assert.equal(result.status(),200);assert.equal((await result.body()).readUInt32BE(16),size);}
  assert.equal(await page.locator('.site-header .brand-subtitle').textContent(),'OUTFIT OF THE DEEN');
  await page.getByText('Etalase sementara tidak tersedia',{exact:true}).waitFor();
  assert.equal(await page.locator('meta[name=robots]').getAttribute('content'),'noindex,nofollow');
  await page.getByRole('button',{name:'Ganti tema'}).click();
  assert.equal(await page.locator('html').getAttribute('data-theme'),'dark');
  assert.equal(await page.getByText('OOTD dapat menerima komisi dari pembelian melalui tautan afiliasi',{exact:false}).count(),0);
  assert.equal(await page.locator('.site-footer p').count(),0);
  assert.equal(await page.locator('#looks').count(),0);
  assert.equal(await page.locator('.site-header a').filter({hasText:/Outfit set|Tentang/i}).count(),0);
  await page.getByRole('contentinfo').getByRole('link',{name:'Syarat Penggunaan'}).click();
  await page.getByRole('heading',{name:'Syarat Penggunaan'}).waitFor();
  await page.getByRole('contentinfo').getByRole('link',{name:'Kontak'}).click();
  await page.getByRole('heading',{name:'Kontak',exact:true}).waitFor();
  await page.getByRole('button',{name:'Kirim pesan',exact:true}).waitFor();
  assert.equal(await page.locator('a[href^="mailto:"]').count(),0);
  assert.ok(!(await page.locator('body').innerText()).includes('ootd.web.id@gmail.com'));
  for(const label of ['Nama','Email pengirim','Nomor WhatsApp (opsional)','Pesan'])assert.equal(await page.getByLabel(label,{exact:true}).count(),1);
  await page.getByRole('button',{name:'Lampirkan file atau foto'}).waitFor();
  await page.getByRole('contentinfo').getByRole('link',{name:'Tentang Kami'}).click();
  await page.getByRole('heading',{name:'Tentang Kami',exact:true}).waitFor();
  await page.locator('article.prose').getByText('OOTD — Wear Your Values.',{exact:true}).waitFor();
  await page.getByText('OOTD dapat menerima komisi dari pembelian melalui tautan afiliasi',{exact:false}).waitFor();
  assert.equal(await page.locator('html').getAttribute('data-theme'),'dark');
  await page.getByRole('contentinfo').getByRole('link',{name:'Kebijakan Privasi'}).click();
  await page.getByRole('heading',{name:'Kebijakan privasi',exact:true}).waitFor();
  await page.goto(origin+'/?produk=missing');
  await page.getByRole('alert').waitFor();
  assert.deepEqual(errors,[]);
  await page.screenshot({path:'browser-evidence/static-preview.png',fullPage:true});
  console.log('PASS static preview: plain HTTP files, theme persistence, query routing and offline fallback');
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);server.close();process.exitCode=1;});
