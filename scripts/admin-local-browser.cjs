const {chromium}=require('/tmp/ootd-browser/node_modules/playwright');
const assert=require('node:assert/strict'),{spawn}=require('node:child_process');
const fs=require('node:fs');
assert.ok(fs.existsSync('out/admin-private/Buka-Admin.cmd'));
assert.match(fs.readFileSync('out/admin-private/Buka-Admin.cmd','utf8'),/node server\.cjs --open/);
assert.ok(fs.existsSync('out/admin-private/PETUNJUK.txt'));
const child=spawn(process.execPath,['out/admin-private/server.cjs'],{stdio:'inherit'});
(async()=>{
 let ready=false;for(let i=0;i<30;i++){try{const r=await fetch('http://127.0.0.1:4173/');if(r.ok){ready=true;break;}}catch{}await new Promise(r=>setTimeout(r,200));}
 assert.ok(ready,'local admin server failed');
 const r=await fetch('http://127.0.0.1:4173/');assert.match(r.headers.get('content-security-policy'),/frame-ancestors 'none'/);assert.equal(r.headers.get('cache-control'),'no-store');assert.equal((await fetch('http://127.0.0.1:4173/server.cjs')).status,404);assert.equal((await fetch('http://127.0.0.1:4173/Buka-Admin.cmd')).status,404);assert.equal((await fetch('http://127.0.0.1:4173/PETUNJUK.txt')).status,404);
 const browser=await chromium.launch();try{
  const photoPage=await browser.newPage();
  const fixture=require('esbuild').buildSync({stdin:{contents:"import {encodePhoto,encodeCover} from './admin-client/photo';window.encodePhoto=encodePhoto;window.encodeCover=encodeCover;",resolveDir:process.cwd(),loader:'ts'},bundle:true,write:false,format:'iife'}).outputFiles[0].text;
  await photoPage.addScriptTag({content:fixture});
  const output=await photoPage.evaluate(async()=>{const c=document.createElement('canvas');c.width=1200;c.height=1800;const ctx=c.getContext('2d');ctx.fillStyle='#336699';ctx.fillRect(0,0,c.width,c.height);const png=await new Promise(r=>c.toBlob(r,'image/png'));const blobs=await window.encodePhoto(new File([png],'test.png',{type:'image/png'}));return Promise.all(blobs.map(async b=>{const image=await createImageBitmap(b);const result=[b.type,image.width,image.height];image.close();return result;}));});
  assert.deepEqual(output,[['image/webp',360,540],['image/webp',1080,1620]]);const cover=await photoPage.evaluate(async()=>{const c=document.createElement('canvas');c.width=1200;c.height=1800;const png=await new Promise(r=>c.toBlob(r,'image/png'));const b=await window.encodeCover(new File([png],'cover.png',{type:'image/png'}));const i=await createImageBitmap(b);const size=[b.type,i.width,i.height];i.close();return size;});assert.deepEqual(cover,['image/webp',1067,1600]);await photoPage.close();
  for(const width of [360,1280]){
   const page=await browser.newPage({viewport:{width,height:800}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
   // No sign-in requests are permitted during this anonymous UI smoke test.
   await page.route('https://iwpnvfoyjxhgaiegnaza.supabase.co/**',route=>route.abort());
   await page.goto('http://127.0.0.1:4173/');
   await page.getByRole('heading',{name:'Masuk admin'}).waitFor();
   assert.equal(await page.getByLabel('Email',{exact:true}).inputValue(),'ootd.web.id@gmail.com');
   assert.equal(await page.getByLabel('Kata sandi',{exact:true}).getAttribute('type'),'password');
   assert.equal(await page.getByRole('navigation',{name:'Navigasi admin'}).count(),0);
   await page.getByRole('button',{name:'Ganti tema'}).click();
   assert.equal(await page.locator('html').getAttribute('data-theme'),'dark');
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   assert.deepEqual(errors,[]);
   await page.screenshot({path:'browser-evidence/admin-local-'+width+'.png',fullPage:true});await page.close();
  }
 }finally{await browser.close();}
 console.log('PASS private admin: anonymous UI, responsive theme, CSP and no private file serving');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>child.kill());
