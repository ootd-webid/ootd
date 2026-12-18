const {chromium}=require('/tmp/ootd-browser/node_modules/playwright');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const code=require('esbuild').buildSync({entryPoints:['cloudflare/worker.ts'],bundle:true,platform:'node',format:'cjs',write:false}).outputFiles[0].text;
// Use actual decodable fixtures, not fake ftyp-only buffers.
const {execFileSync}=require('node:child_process');
function makeVideoFixtures(){
 const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'ootd-video-fixture-'));
 const freeBox=n=>{const b=Buffer.alloc(n);b.writeUInt32BE(n,0);b.write('free',4);return b;};
 try{
  const mp4=path.join(dir,'source.mp4'),webm=path.join(dir,'source.webm');
  const input=['-nostdin','-hide_banner','-loglevel','error','-f','lavfi','-i','testsrc2=s=160x120:r=24','-t','1.2'];
  execFileSync('ffmpeg',[...input,'-c:v','libx264','-pix_fmt','yuv420p','-threads','1','-an','-movflags','+frag_keyframe+empty_moov+default_base_moof',mp4]);
  execFileSync('ffmpeg',[...input,'-c:v','libvpx','-threads','1','-an',webm]);
  const original=fs.readFileSync(mp4),leading=Buffer.concat([freeBox(8192),original]),large=Buffer.concat([original,freeBox(6*1024*1024)]);
  for(const [name,data,codec] of [['leading.mp4',leading,'h264'],['large.mp4',large,'h264'],['source.webm',fs.readFileSync(webm),'vp8']]){
   const file=path.join(dir,name);fs.writeFileSync(file,data);
   assert.equal(execFileSync('ffprobe',['-v','error','-select_streams','v:0','-show_entries','stream=codec_name','-of','csv=p=0',file],{encoding:'utf8'}).trim(),codec);
   execFileSync('ffmpeg',['-nostdin','-v','error','-i',file,'-map','0:v:0','-f','null','-']);
  }
  return {mp4:original,leading,large,webm:fs.readFileSync(webm)};
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
}
const mod={exports:{}};new Function('module','exports',code)(mod,mod.exports);const worker=mod.exports.default;
const root=path.resolve('out/cloudflare'),origin='https://ootd.web.id',studio='https://studio.ootd.web.id';
const env={ADMIN_DEMO_ENABLED:'true',ASSETS:{async fetch(r){const p=path.resolve(root,'.'+new URL(r.url).pathname);
 if(!p.startsWith(root+path.sep)||!fs.existsSync(p)||!fs.statSync(p).isFile())return new Response('Not found',{status:404});
 return new Response(fs.readFileSync(p),{headers:{'Content-Type':p.endsWith('.js')?'text/javascript':p.endsWith('.css')?'text/css':'text/html; charset=utf-8'}});
}}};
(async()=>{const browser=await chromium.launch();try{

 // Exercise the catalogue search controls with an isolated response from the search service.
 const searchPage=await browser.newPage({viewport:{width:390,height:844}});
 try {
  await searchPage.route(origin+'/search-fixture',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><div id="root"></div>'}));
  const searchBundle=require('esbuild').buildSync({stdin:{contents:`
   import {useState} from 'react';
   import {createRoot} from 'react-dom/client';
   import {CatalogSearch} from './components/catalog-search';
   function Fixture(){const [query,setQuery]=useState('');return <CatalogSearch query={query} change={setQuery}/>;}
   createRoot(document.getElementById('root')).render(<Fixture/>);
  `,resolveDir:process.cwd(),loader:'tsx'},bundle:true,jsx:'automatic',platform:'browser',write:false,define:{
   'process.env.NODE_ENV':'"production"','process.env.NEXT_PUBLIC_SUPABASE_URL':'"https://search-fixture.supabase.co"','process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY':'"fixture"',
  }}).outputFiles[0].text;
  const requests=[];
  await searchPage.route('https://search-fixture.supabase.co/**',route=>{
   const req=route.request(),headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'GET, POST, OPTIONS','Access-Control-Allow-Headers':'apikey, content-type'};
   if(req.method()==='OPTIONS')return route.fulfill({status:204,headers});
   if(req.url().endsWith('/status'))return route.fulfill({json:{text:true},headers});
   const payload=req.postDataJSON();requests.push(payload);
   return route.fulfill({status:200,json:{ids:['fixture-id']},headers});
  });
  await searchPage.goto(origin+'/search-fixture');
  await searchPage.addScriptTag({content:searchBundle});
  const textInput=searchPage.getByRole('searchbox',{name:'Cari produk'});
  await searchPage.locator('form[data-enhanced=true]').waitFor();
  assert.equal(await searchPage.locator('input[type=file]').count(),0);
  assert.equal(await searchPage.getByRole('button',{name:'Cari lewat foto'}).count(),0);
  // Explicit category, variant and budget constraints stay local. The separate
  // unconstrained description query must still exercise the semantic endpoint.
  await textInput.fill('abaya hitam');await textInput.press('Enter');
  assert.equal(await textInput.inputValue(),'abaya hitam');
  await textInput.fill('gamis kondangan di bawah Rp150 ribu');await textInput.press('Enter');
  assert.equal(await textInput.inputValue(),'gamis kondangan di bawah Rp150 ribu');
  assert.equal(await searchPage.getByText('Hasil pencarian berdasarkan deskripsi.',{exact:true}).count(),0);
  await textInput.fill('inspirasi elegan');await textInput.press('Enter');
  await searchPage.getByText('Hasil pencarian berdasarkan deskripsi.',{exact:true}).waitFor();
  assert.deepEqual(requests,[{query:'inspirasi elegan'}]);
 }finally{await searchPage.close();}

 // Exercise a real MediaRecorder WebM export, which can report Infinity duration.
 // Chromium builds without a native MP4 encoder still run the timing unit tests.
 const conversionPage=await browser.newPage();
 try{
  const bundle=require('esbuild').buildSync({stdin:{contents:"import {prepareVideo} from './admin-client/video';import {isMp4Download} from './lib/mp4-download';window.ootdExportTest={prepareVideo,isMp4Download};",resolveDir:process.cwd(),loader:'ts'},bundle:true,platform:'browser',write:false}).outputFiles[0].text;
  await conversionPage.addScriptTag({content:bundle});
  const result=await conversionPage.evaluate(async()=>{
   const supports=type=>MediaRecorder.isTypeSupported(type);
   const webm=['video/webm;codecs=vp8','video/webm'].find(supports);
   if(!webm||!['video/mp4;codecs=avc1.42001E,mp4a.40.2','video/mp4;codecs=avc1,mp4a.40.2','video/mp4'].some(supports)||!HTMLVideoElement.prototype.captureStream)return {skipped:true};
   const canvas=document.createElement('canvas');canvas.width=160;canvas.height=120;document.body.append(canvas);
   const ctx=canvas.getContext('2d'),stream=canvas.captureStream(24),recorder=new MediaRecorder(stream,{mimeType:webm}),parts=[];
   const recorded=new Promise((resolve,reject)=>{recorder.ondataavailable=e=>{if(e.data.size)parts.push(e.data);};recorder.onstop=()=>resolve(new Blob(parts,{type:'video/webm'}));recorder.onerror=()=>reject(Error('fixture WebM recording failed'));});
   let frame=0;const draw=()=>{ctx.fillStyle=frame++%2?'#824b56':'#faf6f3';ctx.fillRect(0,0,160,120);};
   draw();recorder.start();const timer=setInterval(draw,42);
   await new Promise(resolve=>setTimeout(resolve,1400));recorder.stop();const source=await recorded;clearInterval(timer);stream.getTracks().forEach(t=>t.stop());
   const output=await window.ootdExportTest.prepareVideo(source,true);
   return {skipped:false,valid:await window.ootdExportTest.isMp4Download(output),size:output.size,mime:output.type};
  });
  if(!result.skipped){assert.equal(result.valid,true);assert.equal(result.mime,'video/mp4');assert.ok(result.size>100);}
  else console.log('SKIP real WebM export: native browser encoder unavailable; timing unit test covers unknown duration.');
 }finally{await conversionPage.close();}
 const page=await browser.newPage({viewport:{width:360,height:800}}),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('https://iwpnvfoyjxhgaiegnaza.supabase.co/**',r=>r.abort());
 const serve=async route=>{
  const req=route.request(),r=await worker.fetch(new Request(req.url(),{method:req.method()}),env);
  await route.fulfill({status:r.status,headers:Object.fromEntries(r.headers),body:Buffer.from(await r.arrayBuffer())});
 };
 await page.route(origin+'/**',serve);await page.route(studio+'/**',serve);
 await page.route('https://static.cloudflareinsights.com/beacon.min.js',route=>route.fulfill({contentType:'text/javascript',body:'window.ootdRumFixtureLoaded=true;'}));
 // Build-only info fragments are exposed through their canonical page, not as separate URLs.
 const infoRes=await worker.fetch(new Request(origin+'/?halaman=kontak'),env);
 assert.equal(infoRes.status,200);
 const infoHtml=await infoRes.text();
 assert.match(infoHtml,/<h1>Kontak<\/h1>/);
 assert.ok(infoHtml.includes('rel="canonical" href="https://ootd.web.id/?halaman=kontak"'));
 assert.equal((await worker.fetch(new Request(origin+'/_site-info/kontak.html'),env)).status,404);
 // Journal HTML is server-rendered. Simulate only public upstream data, never write production.
 const originalFetch=globalThis.fetch;
 try{
  globalThis.fetch=async(input,init)=>{const u=new URL(String(input));if(u.hostname==='iwpnvfoyjxhgaiegnaza.supabase.co')return Response.json(u.pathname.includes('ootd_journal_articles')?[{id:'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',slug:'panduan-hijab',title:'Tampil Rapi Tanpa Banyak Ornamen: Cara Menyeimbangkan Siluet dan Detail',excerpt:'Padukan busana berpotongan atau bertekstur kuat dengan item sederhana, lalu cek kecocokan siluet dan kebutuhan sebelum memilih.',body:'Mulai dari kebutuhan nyata sebelum memilih busana.\n\n## Pilihan produk\n\nIsi artikel berikutnya.',topic:'Padu padan',product_ids:['bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'],published_at:'2026-12-05T00:00:00Z',updated_at:'2026-12-05T00:00:00Z',ootd_journal_audio_jobs:[{state:'ready',duration_seconds:120,article_revision:3}]}]:u.pathname.endsWith('/products')?[{id:'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',slug:'hijab',name:'Produk fixture',price:10000,status:'active',product_images:[{id:'cccccccc-cccc-cccc-cccc-cccccccccccc',position:0}]}]:[]);return originalFetch(input,init);};
  await page.emulateMedia({colorScheme:'dark'});
  const journal=await page.goto(origin+'/journal');assert.equal(journal.status(),200);
  assert.equal(journal.headers()['cache-control'],'no-store, no-transform');
  await page.waitForFunction(()=>window.ootdRumFixtureLoaded===true);
  await page.setViewportSize({width:390,height:844});
  await page.waitForFunction(()=>document.querySelector('.journal-controls>.header-search'));
  const mobileControls=await page.evaluate(()=>{
   const search=document.querySelector('.journal-controls>.header-search').getBoundingClientRect(),filter=document.querySelector('.journal-filter').getBoundingClientRect(),header=document.querySelector('.site-header').getBoundingClientRect();
   return {below:search.top>=header.bottom,separate:search.right<=filter.left,overflow:document.documentElement.scrollWidth>innerWidth+1};
  });
  assert.deepEqual(mobileControls,{below:true,separate:true,overflow:false});
  await page.setViewportSize({width:1280,height:900});
  await page.waitForFunction(()=>document.querySelector('.site-header .header-search'));
  const journalSearch=page.getByRole('searchbox',{name:'Cari journal'});
  await journalSearch.fill('zzzznomatch');await page.getByRole('search').evaluate(form=>form.requestSubmit());
  await page.getByRole('status').filter({hasText:'Tidak ada artikel yang cocok'}).waitFor();
  assert.equal(await page.locator('.story:visible').count(),0);
  await journalSearch.fill('');await page.getByRole('search').evaluate(form=>form.requestSubmit());
  await page.getByRole('link',{name:/Dengarkan/}).waitFor();
  const favorite=page.locator('.journal-save').first(),badge=page.locator('.journal-saved .nav-saved-count');
  assert.equal(await badge.isVisible(),false,'zero favorites hides badge');
  await favorite.click();
  assert.equal(await favorite.getAttribute('aria-pressed'),'true');
  assert.equal(await badge.textContent(),'1');
  assert.equal(await badge.isVisible(),true);
  assert.equal(await page.getByRole('link',{name:'Artikel tersimpan (1)',exact:true}).count(),1);
  const checkHeart=async()=>{assert.equal(await favorite.evaluate(el=>{const svg=getComputedStyle(el.querySelector('svg'));return getComputedStyle(el).backgroundColor==='rgba(0, 0, 0, 0)'&&svg.fill===svg.color&&svg.fill!=='none';}),true,'saved heart remains visible, not a solid circle');};
  await checkHeart();
  await favorite.click();assert.equal(await badge.isVisible(),false);assert.equal(await favorite.getAttribute('aria-pressed'),'false');
  await favorite.click();
  await page.reload();await badge.waitFor({state:'visible'});assert.equal(await badge.textContent(),'1');await checkHeart();
  await page.getByRole('link',{name:'Artikel tersimpan (1)',exact:true}).click();
  await page.waitForURL('**/journal?disimpan=1');
  await badge.waitFor({state:'visible'});assert.equal(await badge.textContent(),'1');assert.equal(await page.locator('.journal-saved').getAttribute('aria-current'),'page');
  await favorite.click();await page.getByRole('status').filter({hasText:'Belum ada artikel tersimpan.'}).waitFor();assert.equal(await badge.isVisible(),false);
  await page.getByRole('link',{name:'Artikel tersimpan (0)',exact:true}).click();await page.waitForURL('**/journal');
  await favorite.click();assert.equal(await badge.textContent(),'1');
  assert.equal(await favorite.getAttribute('aria-pressed'),'true');
  await page.locator('[data-topic-filter="Panduan"]').click();
  assert.equal(await page.locator('#journal-sort').count(),1);
  assert.equal(await page.locator('#journal-date').count(),1);
  await page.locator('[data-topic-filter=""]').click();
  assert.equal(await page.locator('.site-header .brand-subtitle').textContent(),'OUTFIT OF THE DEEN');
  assert.equal(await page.locator('.site-header .brand-slogan').textContent(),'Wear Your Values.');
  assert.equal(await page.locator('footer .footer-brand svg').getAttribute('viewBox'),'-4 -4 72 72');
  assert.equal(await page.locator('footer .footer-brand svg circle[cx="50"][cy="14"][fill="#C4A26B"]').count(),1);
  assert.equal(await page.locator('link[rel="manifest"]').getAttribute('href'),'/manifest.webmanifest');
  assert.equal(await page.locator('.site-header .brand>svg').getAttribute('viewBox'),'-4 -4 72 72');
  assert.equal(await page.locator('.site-header .brand>svg circle[cx="50"][cy="14"][fill="#C4A26B"]').count(),1);
  assert.ok(await page.locator('.site-header .brand>svg').evaluate(el=>{const r=el.getBoundingClientRect();return Math.abs(r.width-r.height)<1&&r.width>=32;}));
  assert.equal(await page.getByRole('navigation',{name:'Navigasi utama'}).getByRole('link').count(),2);
  assert.equal(await page.getByRole('link',{name:/Dengarkan/}).getAttribute('href'),'/journal/panduan-hijab?dengarkan=1#narasi');
  assert.equal(await page.locator('html').getAttribute('data-theme'),'light');
  assert.equal(await page.evaluate(()=>getComputedStyle(document.documentElement).getPropertyValue('--bg').trim()),'#F7F5F0');
  const toggle=page.getByRole('button',{name:'Ganti tema'});await toggle.click();assert.equal(await page.locator('html').getAttribute('data-theme'),'dark');
  assert.equal(await page.evaluate(()=>getComputedStyle(document.documentElement).getPropertyValue('--bg').trim()),'#1D2421');
  await page.goto(origin+'/journal/panduan-hijab');await badge.waitFor({state:'visible'});assert.equal(await badge.textContent(),'1');assert.equal(await page.locator('html').getAttribute('data-theme'),'dark');await page.getByRole('button',{name:'Ganti tema'}).click();assert.equal(await page.evaluate(()=>localStorage.getItem('ootd-theme')),'light');
  for(const width of [320,360,768,1280]){
   await page.setViewportSize({width,height:800});
   await page.goto(origin+'/journal/panduan-hijab');
   await page.locator('.article-head h1').waitFor();
   assert.equal(await page.locator('.narration audio').getAttribute('preload'),'none');
   assert.equal(await page.locator('.narration audio').getAttribute('src'),'/journal/panduan-hijab/audio?revision=3');
   assert.equal(await page.locator('.narration audio').getAttribute('controls'),null);
   assert.equal(await page.locator('.narration audio').isVisible(),false);
   const follow=page.getByRole('button',{name:'Ikuti teks',exact:true}),auto=page.getByRole('button',{name:'Putar otomatis',exact:true});
   assert.equal(await follow.getAttribute('aria-pressed'),'true');
   await follow.click();assert.equal(await follow.getAttribute('aria-pressed'),'false');
   await follow.click();assert.equal(await follow.getAttribute('aria-pressed'),'true');
   await auto.click();assert.equal(await auto.getAttribute('aria-pressed'),'true');assert.equal(await page.evaluate(()=>localStorage.getItem('ootd-journal-autoplay')),'1');
   await auto.click();assert.equal(await auto.getAttribute('aria-pressed'),'false');
   await page.locator('.narration-speed').click();await page.locator('.narration-speed').click();
   assert.equal(await page.locator('.narration audio').evaluate(el=>el.playbackRate),1.5);
   assert.equal(await page.locator('.narration audio').evaluate(el=>el.paused),true);
   const metrics=await page.evaluate(()=>({font:parseFloat(getComputedStyle(document.querySelector('.article-head h1')).fontSize),header:document.querySelector('.article-head').getBoundingClientRect().height,proseTop:document.querySelector('.prose').getBoundingClientRect().top,cover:document.querySelector('.article-head .cover').getBoundingClientRect().height,coverWidth:document.querySelector('.article-head .cover').getBoundingClientRect().width,articleWidth:document.querySelector('.article-head').getBoundingClientRect().width,playerTop:document.querySelector('.narration').getBoundingClientRect().top,playerBottom:document.querySelector('.narration').getBoundingClientRect().bottom,titleBottom:document.querySelector('.article-head h1').getBoundingClientRect().bottom,coverTop:document.querySelector('.article-head .cover').getBoundingClientRect().top,playerOverflow:document.querySelector('.narration').scrollWidth>document.querySelector('.narration').clientWidth+1,overflow:document.documentElement.scrollWidth>innerWidth+1}));
   assert.ok(metrics.font<=28,'Article title stays compact: '+JSON.stringify(metrics));assert.ok(metrics.cover>=200&&Math.abs(metrics.coverWidth-metrics.articleWidth)<2&&!metrics.overflow,'Full article cover: '+JSON.stringify(metrics));assert.ok(Math.abs(metrics.coverWidth/metrics.cover-(width<=750?4/3:16/10))<0.06,'Article image aspect ratio');assert.match(await page.locator('.article-head .cover').getAttribute('src'),/\?size=full$/);
   assert.equal(await page.locator('.narration-cue.is-reading').count(),0);
   assert.ok(metrics.playerTop>=metrics.titleBottom&&metrics.playerBottom<=metrics.coverTop&&!metrics.playerOverflow,'Compact player above cover: '+JSON.stringify(metrics));
   assert.equal(await page.locator('.narration').getByText(/Suara AI|Dijeda|Sorotan kalimat|Dengarkan artikel/).count(),0);
   // Exercise the custom controls using a deterministic media clock.
   const reading=await page.evaluate(async()=>{
    const a=document.querySelector('.narration audio'),play=document.querySelector('.narration-play'),slider=document.querySelector('.narration-progress'),follow=document.querySelector('.narration-follow');let time=0,paused=true,ended=false,scrolls=0;
    const fire=name=>a.dispatchEvent(new Event(name)),active=()=>document.querySelector('.narration-cue.is-reading')?.textContent??'',label=()=>play.getAttribute('aria-label');
    Object.defineProperties(a,{duration:{configurable:true,get:()=>120},currentTime:{configurable:true,get:()=>time,set:v=>{time=v;fire('seeking');fire('seeked');}},paused:{configurable:true,get:()=>paused},ended:{configurable:true,get:()=>ended},play:{configurable:true,value:async()=>{paused=false;fire('play');fire('playing');}},pause:{configurable:true,value:()=>{paused=true;fire('pause');}}});
    for(const cue of document.querySelectorAll('.narration-cue'))cue.scrollIntoView=()=>{scrolls++;};
    play.click();await Promise.resolve();const first=active(),playing=label();time=85;fire('timeupdate');const later=active(),followScrolls=scrolls,elapsed=document.querySelector('.narration-time').textContent;
    follow.click();time=0;fire('timeupdate');const scrollsOff=scrolls;follow.click();
    play.click();const pausedLabel=label();slider.value='5';slider.dispatchEvent(new Event('input'));const seek=active(),seekTime=time;
    ended=true;fire('ended');return {first,playing,later,pausedLabel,seek,last:active(),ended:label(),body:document.querySelector('[data-narration-block]').textContent,elapsed,seekTime,followScrolls,scrollsOff};
   });
   assert.match(reading.first,/Tampil Rapi/);assert.equal(reading.playing,'Jeda audio');assert.notEqual(reading.later,reading.first);assert.equal(reading.pausedLabel,'Putar audio');assert.equal(reading.seek,reading.first);assert.equal(reading.last,'');assert.equal(reading.ended,'Putar audio');assert.equal(reading.body,'Mulai dari kebutuhan nyata sebelum memilih busana.');assert.equal(reading.elapsed,'1:25 / 2:00');assert.equal(reading.seekTime,5);assert.equal(reading.scrollsOff,reading.followScrolls);
   await page.getByRole('button',{name:'Ganti tema'}).click();assert.equal(await page.locator('html').getAttribute('data-theme'),'dark');await page.getByRole('button',{name:'Ganti tema'}).click();
   await page.screenshot({path:'browser-evidence/journal-article-minimal-player-'+width+'.png',fullPage:true});
  }
  await page.setViewportSize({width:360,height:800});
  await page.goto(origin+'/journal');assert.equal(await page.locator('html').getAttribute('data-theme'),'light');
  await page.emulateMedia({colorScheme:'light'});
 }finally{globalThis.fetch=originalFetch;}

 for(const path of ['/adminlogin','/admin','/admin/produk','/admin/theme-init.js','/admin/assets/main-ABC123.js']){
  const res=await page.goto(origin+path);assert.equal(res.status(),404);
  assert.equal(res.headers()['cache-control'],'no-store');
  assert.equal(await page.getByRole('heading',{name:'Masuk admin'}).count(),0);
 }
 const login=await page.goto(studio+'/');assert.equal(login.status(),200);
 assert.match(login.headers()['content-security-policy'],/frame-ancestors 'none'/);
 assert.equal(login.headers()['cache-control'],'no-store, no-transform');
 assert.equal(login.headers()['x-robots-tag'],'noindex, nofollow');assert.equal(login.headers()['strict-transport-security'],'max-age=15552000');assert.equal(login.headers()['x-frame-options'],'DENY');assert.ok(!login.headers()['content-security-policy'].includes('unsafe-inline'));
 await page.getByRole('heading',{name:'Masuk admin'}).waitFor();
 assert.equal(await page.getByLabel('Email',{exact:true}).inputValue(),'');assert.equal(await page.getByLabel('Kata sandi',{exact:true}).getAttribute('type'),'password');
 await page.keyboard.press('Tab');assert.equal(await page.evaluate(()=>document.activeElement?.textContent),'Lewati ke konten utama');await page.keyboard.press('Enter');await page.waitForURL(u=>u.hash==='#main-content',{timeout:5000});assert.equal(new URL(page.url()).hash,'#main-content');await page.goto(studio+'/');await page.getByRole('heading',{name:'Masuk admin'}).waitFor();
 assert.equal(await page.getByRole('navigation',{name:'Navigasi admin'}).count(),0);
 await page.waitForURL(studio+'/');
 await page.getByRole('button',{name:'Ganti tema'}).click();assert.equal(await page.locator('html').getAttribute('data-theme'),'dark');
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 for(const width of [360,768,1280]){await page.setViewportSize({width,height:900});for(const theme of ['light','dark']){const toggle=page.getByRole('button',{name:'Ganti tema'});if(await page.locator('html').getAttribute('data-theme')!==theme)await toggle.click();assert.equal(await toggle.getAttribute('aria-pressed'),String(theme==='dark'));assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await page.screenshot({path:'browser-evidence/studio-login-'+width+'-'+theme+'.png',fullPage:true});}}await page.setViewportSize({width:360,height:800});
 assert.deepEqual(errors,[]);
 await page.screenshot({path:'browser-evidence/cloudflare-admin.png',fullPage:true});
 const retired=await page.goto(origin+'/admin-demo');assert.equal(retired.status(),404);
 await page.goto(studio+'/');await page.getByRole('heading',{name:'Masuk admin'}).waitFor();
 const sharp=require('sharp');
 for(const [host,name,shortName,background,rgb] of [[origin,'OOTD','OOTD','#F7F5F0',[247,245,240]],[studio,'OOTD Studio','Studio','#1D2421',[29,36,33]]]){
  const manifestResponse=await worker.fetch(new Request(host+'/manifest.webmanifest'),env);
  assert.equal(manifestResponse.status,200);
  assert.match(manifestResponse.headers.get('content-type'),/application\/manifest\+json/);
  assert.match(manifestResponse.headers.get('cache-control'),/no-cache/);
  const manifest=await manifestResponse.json();
  assert.equal(manifest.name,name);assert.equal(manifest.short_name,shortName);
  assert.equal(manifest.id,'/');assert.equal(manifest.start_url,'/');assert.equal(manifest.scope,'/');
  assert.equal(manifest.display,'standalone');assert.deepEqual(manifest.display_override,['standalone']);
  assert.equal(manifest.background_color,background);assert.equal(manifest.theme_color,background);
  assert.equal(manifest.icons.length,3);assert.equal(manifest.icons.filter(x=>x.purpose==='maskable').length,1);
  for(const icon of manifest.icons){
   const url=new URL(icon.src,host+'/manifest.webmanifest');
   assert.equal(url.origin,host);assert.equal(url.search,'?v=2');
   const response=await worker.fetch(new Request(url),env);assert.equal(response.status,200);assert.match(response.headers.get('content-type'),/image\/png/);
   const {data,info}=await sharp(Buffer.from(await response.arrayBuffer())).ensureAlpha().raw().toBuffer({resolveWithObject:true});
   assert.equal(info.width,Number(icon.sizes.split('x')[0]));assert.equal(info.height,info.width);
   const i=(3*info.width+Math.floor(info.width/2))*4;
   assert.deepEqual([...data.subarray(i,i+4)],[...rgb,255],host+' icon must use its approved background');
  }
 }
 assert.equal(await page.locator('link[rel="manifest"]').getAttribute('href'),'/manifest.webmanifest');
 for(const host of [origin,studio]){
  const ico=await worker.fetch(new Request(host+'/favicon.ico'),env);assert.equal(ico.status,200);assert.match(ico.headers.get('content-type'),/image\/x-icon/);assert.equal(Buffer.from(await ico.arrayBuffer()).readUInt16LE(2),1);
  const png=await worker.fetch(new Request(host+'/favicon-48.png'),env);assert.equal(png.status,200);assert.equal(Buffer.from(await png.arrayBuffer()).readUInt32BE(16),48);
  const googleIcon=await worker.fetch(new Request(host+'/favicon-96.png',{headers:{'User-Agent':'Googlebot-Image/1.0'}}),env);assert.equal(googleIcon.status,200);assert.match(googleIcon.headers.get('content-type'),/image\/png/);const iconBytes=Buffer.from(await googleIcon.arrayBuffer());assert.equal(iconBytes.readUInt32BE(16),96);assert.equal(iconBytes.readUInt32BE(20),96);
 }
 const studioRes=await page.goto(studio+'/');assert.equal(studioRes.status(),200);
 assert.equal(studioRes.headers()['x-robots-tag'],'noindex, nofollow');
 await page.getByRole('heading',{name:'Masuk admin'}).waitFor();await page.waitForURL(studio+'/');
 assert.equal(await page.locator('link[rel=icon][type="image/svg+xml"]').getAttribute('href'),'/favicon.svg');
 assert.equal(await page.getByRole('alert').count(),0);
 assert.equal(await page.getByRole('link',{name:'← Etalase'}).getAttribute('href'),origin+'/');
 assert.deepEqual(errors,[]);
 // Mock Auth only inside this isolated browser; no production credentials or writes.
 const authOrigin='https://iwpnvfoyjxhgaiegnaza.supabase.co';
 await page.unroute(authOrigin+'/**');
 const user={id:'00000000-0000-4000-8000-000000000001',aud:'authenticated',role:'authenticated',email:'ootd.web.id@gmail.com',app_metadata:{role:'admin'},user_metadata:{},created_at:'2026-01-01T00:00:00Z',factors:[]};
 const now=Math.floor(Date.now()/1000);
 const jwt=Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url')+'.'+Buffer.from(JSON.stringify({sub:user.id,aud:'authenticated',role:'authenticated',aal:'aal2',amr:[{method:'password',timestamp:now},{method:'totp',timestamp:now}],exp:now+3600,iat:now})).toString('base64url')+'.'+Buffer.from('fixture').toString('base64url');
 const session={access_token:jwt,refresh_token:'fixture-refresh-token',token_type:'bearer',expires_in:3600,expires_at:now+3600,user};
 let analyticsFail=false,analyticsRequests=0;
 let membershipFail=false,user401Once=false,refreshCount=0;
 let authenticated=false,captionCount=0,marketCount=0,marketWrites=0,productWrites=0;const coverRequests=[];
 let marketStatus={settings:{enabled:true,min_age_days:30,interval_days:30,run_time:'02:00',mode:'automatic',fields:['price','title','description','variants'],revision:0},eligible:2,next_check:'2026-12-04T19:00:00Z',history:[]};
 let socialSettings={enabled:false,platforms:['facebook_feed','instagram_feed'],days:[1,2,3,4,5,6,7],times:['09:00','19:00'],caption_mode:'stored',updated_at:'2026-12-01T00:00:00Z'},socialQueue=[];
 const item={id:'00000000-0000-4000-8000-000000000002',name:'Produk fixture',slug:'produk-fixture',affiliate_url:'https://shopee.co.id/fixture',marketplace:'shopee',category_id:'00000000-0000-4000-8000-000000000003',audience:'women',price:80000,updated_at:'2026-11-01T00:00:00Z',first_published_at:'2026-10-01T00:00:00Z',note:'Contoh',sizes:[],colors:[],status:'active',deleted_at:null,product_images:[]};
 const photoId='00000000-0000-4000-8000-000000000021',videoId='00000000-0000-4000-8000-000000000022',photoPath=item.id+'/'+photoId+'-1080.webp',videoPath=item.id+'/'+videoId+'.mp4';
 let downloadFixture=false;const masterRequests=[];let uploadFixture=false,uploadDenied=false,uploadWrites=0,uploadNetworkFailures=0,relayWrites=0;const uploadedObjects=new Map(),confirmedObjects=new Set();const mediaFixtures=makeVideoFixtures(),mp4Fixture=mediaFixtures.mp4;
 await page.route(studio+'/api/studio/video-upload/**',async route=>{
  assert.ok(uploadFixture,'unexpected Studio upload relay');
  const req=route.request(),headers=await req.allHeaders(),body=req.postDataBuffer();
  assert.ok(body?.length);assert.ok(headers.authorization?.startsWith('Bearer '));
  const originalFetch=globalThis.fetch;
  let response;
  try{
   globalThis.fetch=async(input,init)=>{
    const url=new URL(String(input));assert.equal(url.origin,authOrigin);assert.equal(new Headers(init.headers).get('authorization'),headers.authorization);
    if(url.pathname==='/rest/v1/rpc/ootd_studio_access')return Response.json(true);
    assert.ok(url.pathname.startsWith('/storage/v1/object/'));assert.deepEqual(Buffer.from(init.body),body);assert.equal(new Headers(init.headers).get('x-upsert'),'false');
    uploadedObjects.set(url.pathname,body.length);relayWrites++;return Response.json({Key:url.pathname});
   };
   response=await worker.fetch(new Request(req.url(),{method:req.method(),headers:{...headers,origin:studio},body}),env);
  }finally{globalThis.fetch=originalFetch;}
  return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
 });
 let overviewFixture=false,threadsHealthChecks=0;
 await page.route(authOrigin+'/**',async route=>{
  const req=route.request(),url=new URL(req.url()),headers={'access-control-allow-origin':studio,'access-control-allow-headers':req.headers()['access-control-request-headers']||'authorization, apikey, x-upsert, content-type, x-client-info','access-control-allow-methods':'GET, HEAD, POST, PATCH, OPTIONS','content-type':'application/json'};
  const reply=(status,data)=>route.fulfill({status,headers,body:JSON.stringify(data)});
  if(req.method()==='OPTIONS')return route.fulfill({status:204,headers});
  if(url.pathname==='/auth/v1/token'){if(url.searchParams.get('grant_type')==='refresh_token')refreshCount++;authenticated=true;return reply(200,session);}
  if(url.pathname==='/auth/v1/user'){if(user401Once){user401Once=false;return reply(401,{code:'bad_jwt',message:'JWT expired'});}return authenticated?reply(200,user):reply(401,{message:'Invalid session'});}
  if(url.pathname==='/rest/v1/rpc/ootd_intelligence_report')return reply(200,[]);
  if(url.pathname==='/rest/v1/rpc/ootd_studio_operations_day'){
   assert.equal(user.email,'ootd.web.id@gmail.com');const b=req.postDataJSON();
   const row={id:'fixture-review',channel:'instagram',kind:'reels',slot:b.day_value+'T09:00:00+07:00',title:'Konten fixture belum pasti',stage:'mofu',angle:'detail_nyata',delivery:'uncertain',story:'ready',comment_status:'not_recorded',audio:'not_applicable'};
   return reply(200,{as_of:new Date().toISOString(),day:b.day_value,rows:[row],attention:[{...row,priority:0}],totals:{total:1,published:0,attention:1,cancelled:0}});
  }
  if(url.pathname==='/rest/v1/rpc/ootd_funnel_report'){
   assert.equal(user.email,'ootd.web.id@gmail.com');const b=req.postDataJSON();
   return reply(200,{as_of:new Date().toISOString(),start_on:b.start_on,end_on:b.end_on,targets:[['facebook',25,40,35],['instagram',40,35,25],['threads',50,30,20],['journal',60,40,0]].map(([channel,tofu,mofu,bofu])=>({channel,tofu,mofu,bofu,revision:1,updated_at:new Date().toISOString()})),stages:[],upcoming:[],refresh:[]});
  }
  if(url.pathname==='/rest/v1/rpc/ootd_analytics_report'){
   analyticsRequests++;if(analyticsFail)return reply(503,{message:'fixture report unavailable'});
   assert.equal(user.email,'ootd.web.id@gmail.com');const b=req.postDataJSON(),first=Date.parse(b.start_on+'T00:00:00Z'),last=Date.parse(b.end_on+'T00:00:00Z'),days=Math.round((last-first)/86400000)+1;assert.ok(days>=1&&days<=90);
   const google=b.selected_source==='google',empty=b.selected_source==='pinterest';
   const totals=empty?{views:0,catalog_views:0,product_views:0,clicks:0}:google?{views:32,catalog_views:8,product_views:24,clicks:6}:{views:88,catalog_views:16,product_views:72,clicks:10};
   const daily=Array.from({length:days},(_,i)=>({day:new Date(first+i*86400000).toISOString().slice(0,10),...(i===days-1?totals:{views:0,catalog_views:0,product_views:0,clicks:0})}));
   return reply(200,{as_of:new Date().toISOString(),timezone:'Asia/Jakarta',start_on:b.start_on,end_on:b.end_on,previous_start:new Date(first-days*86400000).toISOString().slice(0,10),previous_end:new Date(first-86400000).toISOString().slice(0,10),available_since:'2026-01-01',last_recorded_day:b.end_on,source:b.selected_source,totals,previous:{views:55,catalog_views:15,product_views:40,clicks:5},daily,sources:empty?[]:google?[{source:'google',...totals}]:[{source:'direct',views:56,catalog_views:8,product_views:48,clicks:4},{source:'google',views:32,catalog_views:8,product_views:24,clicks:6}],products:empty?[]:[{id:item.id,name:'Gamis Analytics fixture',slug:item.slug,status:'active',category:'Busana Muslim',marketplace:'shopee',views:totals.product_views,clicks:totals.clicks}],product_count:empty?0:1,categories:empty?[]:[{name:'Busana Muslim',views:totals.product_views,clicks:totals.clicks}],marketplaces:empty?[]:[{name:'shopee',views:totals.product_views,clicks:totals.clicks}]});
  }
  if(url.pathname==='/rest/v1/rpc/ootd_social_intelligence_report'){
   const b=req.postDataJSON(),channels=['facebook','instagram','threads'],days=Math.round((Date.parse(b.end_on)-Date.parse(b.start_on))/86400000)+1;
   assert.ok(days>=1&&days<=90);assert.equal(user.email,'ootd.web.id@gmail.com');
   const delivery=channels.map((platform,i)=>({platform,published:[2,3,5][i],failed:i===0?1:0,uncertain:0,cancelled:0,pending:0}));
   const referrals=channels.map((platform,i)=>({platform,views:[14,5,4][i],product_views:[8,3,2][i],clicks:[3,0,1][i]}));
   const native=channels.map((channel,i)=>({channel,eligible:delivery[i].published,observed:i===0?1:delivery[i].published,comparable:i===0?0:1,last_observed:new Date().toISOString(),metrics:channel==='threads'?[{key:'views',covered:5,total:110},{key:'likes',covered:5,total:0},{key:'replies',covered:5,total:2},{key:'reposts',covered:5,total:0},{key:'quotes',covered:5,total:0},{key:'shares',covered:0,total:null}]:[{key:'reactions',covered:i===0?0:3,total:i===0?null:0},{key:'comments',covered:i===0?1:3,total:2}]}));
   const daily=Array.from({length:days},(_,i)=>channels.map((channel,j)=>({channel,day:new Date(Date.parse(b.start_on)+i*86400000).toISOString().slice(0,10),published:i===days-1?delivery[j].published:0,failed:i===days-1?delivery[j].failed:0,uncertain:0,views:i===days-1?referrals[j].views:0,clicks:i===days-1?referrals[j].clicks:0}))).flat();
   return reply(200,{as_of:new Date().toISOString(),start_on:b.start_on,end_on:b.end_on,delivery,formats:[],referrals,threads_evidence:[],overview:{native,daily,sync:{meta:{state:'ready',checked_at:new Date().toISOString()},threads:{state:'ready',checked_at:new Date().toISOString()}}}});
  }
  if(url.pathname==='/rest/v1/rpc/ootd_meta_engagement_history')return reply(200,{as_of:new Date().toISOString(),sync:{state:'ready',finished_at:new Date().toISOString()},coverage:[],groups:[],rows:[]});
  if(url.pathname==='/rest/v1/ootd_journal_settings')return reply(200,{enabled:false,auto_publish:false,publish_time:'08:00:00',revision:0});
  if(url.pathname==='/rest/v1/ootd_journal_jobs')return reply(200,[]);
  if(url.pathname==='/rest/v1/rpc/ootd_team_owner')return reply(200,user.email==='ootd.web.id@gmail.com');
  if(url.pathname==='/rest/v1/rpc/ootd_totp_required')return reply(200,false);
  if(url.pathname.startsWith('/auth/v1/factors/'))throw Error('Unexpected authenticator challenge when disabled');
  if(url.pathname==='/rest/v1/rpc/ootd_studio_access')return membershipFail?reply(503,{message:'Temporary connection failure'}):reply(200,true);
  if(url.pathname==='/rest/v1/rpc/ootd_can_edit_product')return reply(200,user.email==='ootd.web.id@gmail.com'||item.status==='draft');
  if(url.pathname==='/rest/v1/rpc/ootd_product_permissions')return reply(200,[{product_id:item.id,editable:user.email==='ootd.web.id@gmail.com'||item.status==='draft',contributor:user.email}]);
  if(url.pathname==='/rest/v1/rpc/ootd_record_copy'){assert.equal(req.postDataJSON().target_product,item.id);assert.ok(['copy_link','copy_caption','copy_caption_link','copy_public_link'].includes(req.postDataJSON().copy_action));return reply(200,null);}
  if(url.pathname==='/functions/v1/ootd-cover'){
   const b=req.postDataJSON();coverRequests.push(b.action);
   assert.ok(['cover_status','free_status','free_sources','free_preview'].includes(b.action),'Navigation and review must not generate, configure, or publish covers');
   if(b.action==='free_status')return reply(200,{jobs:[{id:'fixture-free-review',product_id:item.id,source_id:'fixture-source',mode:'cloudflare',stale:true,state:'review',error_code:null,created_at:'2026-12-01T08:00:00Z',reviewable:false,hash:'a'.repeat(64)}]});
   if(b.action==='free_sources'){assert.equal(b.product_id,item.id);return reply(200,{sources:[{id:'fixture-source',position:0,url:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aSzkAAAAASUVORK5CYII='}]});}
   if(b.action==='free_preview'){assert.equal(b.product_id,item.id);assert.equal(b.job_id,'fixture-free-review');const url='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aSzkAAAAASUVORK5CYII=';return reply(200,{source:url,result:url,reviewedVersion:'2026-12-02T08:00:00Z',hash:'a'.repeat(64)});}
   return reply(200,{settings:{enabled:false,style:'soft_luxury',updated_at:'2026-12-01T00:00:00Z'},covered:[item.id],jobs:Array.from({length:6},(_,i)=>({id:'fixture-cover-'+i,product_id:item.id,state:'published',purpose:i%2?'social_thumbnail_feed':'catalog_cover',model:'fixture-model',fidelity:'pass',usage:{total_tokens:200},verification_usage:{total_tokens:100},automatic:false,created_at:'2026-12-01T08:00:00Z',updated_at:'2026-12-01T08:00:00Z',products:{name:item.name},current:i===0}))});
  }
  if(url.pathname==='/functions/v1/ootd-social'){
   assert.equal(user.email,'ootd.web.id@gmail.com');const b=req.postDataJSON();
   if(overviewFixture&&b.action==='threads_status')return reply(200,{queue:[{id:'overview-finished',slot:new Date().toISOString(),topic:'Konten contoh terbit',product_name:'',state:'published'}]});
   if(b.action==='message_setup')return reply(200,{callback_url:'https://example.invalid/webhook',verify_token:'fixture-token-not-a-secret'});
   if(b.action==='message_status')return reply(200,{settings:['facebook','instagram'].map(provider=>({provider,mode:'review',revision:0,verified_at:null,last_inbound_at:null})),messages:[]});
   if(b.action==='comment_status')return reply(200,{settings:[],receipts:[]});
   if(b.action==='draft_media')return reply(200,{media:[],link_current:true});
   if(b.action==='queue_date'){assert.match(b.date,/^20\d{2}-\d{2}-\d{2}$/);return reply(200,{queue:socialQueue.filter(q=>new Date(Date.parse(q.slot)+7*3600000).toISOString().slice(0,10)===b.date)});}
   if(b.action==='save_market'){assert.equal(b.settings.min_age_days,45);assert.equal(b.settings.run_time,'03:30');assert.equal(b.settings.revision,0);marketStatus.settings={...b.settings,revision:1};}
   if(b.action==='connect')return reply(400,{error:'Izin belum lengkap: instagram_content_publish.'});
   if(b.action==='pinterest_status')return reply(200,{connection:{state:'disconnected',username:null,account_type:null,expires_at:null,checked_at:null},oauth_config:{app_id:'1649427',redirect_uri:'https://studio.ootd.web.id/integrasi/oauth/callback',configured:false,revision:0,login_config_id:null,verified_at:null,ready:false}});
   if(b.action==='threads_status')return reply(200,{connection:{state:'valid',username:'ootd.web.id',expires_at:'2099-01-01T00:00:00Z',checked_at:'2026-12-07T00:00:00Z',enabled:true},strategy:{enabled:true,times:['08:00','10:00','16:00','19:30'],revision:1},queue:[]});
   if(b.action==='threads_insights_status'||b.action==='threads_insights_refresh')return reply(200,{sync:{state:'ready',checked_at:null,error_code:null},posts:[],groups:[]});
   if(b.action==='social_health_check'){
    assert.equal(b.provider,'threads');
    const transient=++threadsHealthChecks===1;
    return reply(200,{connection:{state:transient?'valid':'invalid',username:'ootd.web.id',expires_at:'2099-01-01T00:00:00Z',checked_at:'2026-12-07T00:00:00Z',enabled:true},health:{state:transient?'attention':'invalid',code:transient?'provider_unavailable':'token_expired',checked_at:'2026-12-07T00:00:00Z',last_success_at:null,running:false,expired_lease:false},strategy:{enabled:true,times:['08:00','10:00','16:00','19:30'],revision:1},queue:[]});
   }
   if(b.action==='threads_connect'){assert.equal(b.token,'fixture-threads-token');assert.equal(b.appSecret,'00000000000000000000000000000000');return reply(400,{error:'threads_token_invalid'});}
   if(b.action==='save_calendar'){assert.equal(b.enabled,true);assert.equal(b.calendar.dates[Object.keys(b.calendar.dates)[0]]?.length,5);socialSettings={...socialSettings,enabled:b.enabled,caption_mode:b.caption_mode,calendar:b.calendar,updated_at:'2026-12-01T00:00:01Z'};socialQueue=[{id:'fixture-draft',platform:'facebook_text',slot:Object.keys(b.calendar.dates)[0]+'T15:30:00+07:00',product_name:'Draf terjadwal uji',caption:'Caption fixture\n\n#afiliasi',affiliate_url:'https://s.shopee.co.id/fixture',state:'draft',content_kind:'text',media_paths:[],revision:0}];}
   if(b.action==='edit_draft'){assert.equal(b.id,'fixture-draft');assert.equal(b.revision,0);assert.equal(b.caption,'Caption natural uji');assert.deepEqual(b.media_paths,[]);socialQueue[0]={...socialQueue[0],caption:b.caption+'\n\n#afiliasi',revision:1,edited_at:'2026-12-01T00:00:02Z'};}
   if(b.action==='delete_draft'){assert.equal(b.id,'fixture-draft');assert.equal(b.revision,1);socialQueue[0]={...socialQueue[0],state:'deleted',caption:'',affiliate_url:'',product_name:'Draf dihapus',revision:2};}
   return reply(200,{products:[{id:item.id,name:item.name}],market:marketStatus,connection:{state:'disconnected',page_name:null,instagram_username:null,expires_at:null,data_expires_at:null,checked_at:null},settings:socialSettings,queue:socialQueue,events:[]});
  }
  if(url.pathname==='/auth/v1/logout'){authenticated=false;return route.fulfill({status:204,headers});}
  if(overviewFixture&&url.pathname==='/rest/v1/products'&&req.method()==='HEAD'){
   return route.fulfill({status:200,headers:{...headers,'content-range':'0-0/1','access-control-expose-headers':'content-range'}});
  }
  if(url.pathname==='/rest/v1/products'){if(req.method()==='PATCH'){const patch=req.postDataJSON();if(uploadFixture&&'video_paths' in patch){assert.equal(url.searchParams.get('updated_at'),'eq.'+item.updated_at);assert.equal(patch.video_paths.length,1);assert.ok(uploadedObjects.has('/storage/v1/object/product-videos/'+patch.video_paths[0]));assert.ok(confirmedObjects.has('/storage/v1/object/product-videos/'+patch.video_paths[0]),'web derivative must be confirmed before linking');assert.ok(confirmedObjects.has('/storage/v1/object/ootd-media-masters/'+patch.video_paths[0].replace(/\.(mp4|webm)$/,'-video-master')),'master must be confirmed before linking');uploadWrites++;Object.assign(item,{video_paths:patch.video_paths,video_path:patch.video_paths[0],updated_at:'2026-11-30T00:00:01Z'});return reply(200,{id:item.id,updated_at:item.updated_at});}if(url.searchParams.get('updated_at')!=='eq.'+item.updated_at)return reply(406,{code:'PGRST116',message:'Version conflict'});if('name' in patch){productWrites++;assert.equal(patch.category_id,item.category_id);Object.assign(item,patch,{updated_at:'2026-12-01T08:00:00Z'});return reply(200,{id:item.id,slug:item.slug,first_published_at:item.first_published_at,updated_at:item.updated_at});}marketWrites++;assert.equal(patch.price,90000);assert.equal('sizes' in patch,false,'unselected size must not be overwritten');assert.equal('colors' in patch,false,'unselected colors must not be overwritten');assert.equal('reviews' in patch,false);assert.ok(patch.price_checked_at);Object.assign(item,patch,{updated_at:'2026-11-30T00:00:00Z'});return reply(200,{updated_at:item.updated_at});}if((req.headers()['accept']||'').includes('vnd.pgrst.object'))return reply(200,item);return route.fulfill({status:200,headers:{...headers,'content-range':'0-0/1','access-control-expose-headers':'content-range'},body:JSON.stringify([item])});}
  if(url.pathname==='/rest/v1/rpc/ootd_media_usage')return reply(200,74947632);
  if(uploadFixture&&url.pathname.startsWith('/storage/v1/object/info/')&&req.method()==='GET'){
   assert.ok(req.headers()['authorization']?.startsWith('Bearer '));
   const key=url.pathname.replace('/object/info/','/object/'),size=uploadedObjects.get(key);
   if(size===undefined)return reply(404,{statusCode:'404',message:'Object not found'});
   confirmedObjects.add(key);
   return reply(200,{name:key.split('/').pop(),bucket_id:key.split('/')[4],size,metadata:{size},mimetype:key.endsWith('.webm')?'video/webm':'video/mp4'});
  }
  if(uploadFixture&&url.pathname.startsWith('/storage/v1/object/')&&req.method()==='POST'&&!url.pathname.includes('/sign/')){
   assert.ok(req.headers()['authorization']?.startsWith('Bearer '));assert.equal(req.headers()['x-upsert'],'false');assert.match(req.headers()['content-type'],/^video\/(mp4|webm)$/);
   if(uploadDenied)return reply(403,{message:'Access denied'});
   if(uploadNetworkFailures>0){uploadNetworkFailures--;return route.abort('failed');}
   uploadedObjects.set(url.pathname,req.postDataBuffer()?.length??0);return reply(200,{Key:url.pathname});
  }
  if(uploadFixture&&url.pathname.includes('/storage/v1/object/sign/'))return reply(200,[{path:item.video_path,signedURL:'/object/sign/product-videos/'+item.video_path+'?token=fixture'}]);
  if(downloadFixture&&url.pathname==='/rest/v1/product_images')return reply(200,[{id:photoId,url:photoPath,position:0}]);
  if(downloadFixture&&url.pathname==='/functions/v1/ootd-drive-archive'){
   const b=req.postDataJSON();assert.equal(b.product_id,item.id);assert.ok((b.asset_id===photoId&&b.kind==='photo')||(b.asset_id===videoId&&b.kind==='video'));masterRequests.push(b.kind);
   return route.fulfill({status:200,headers:{...headers,'content-type':b.kind==='photo'?'image/jpeg':'video/mp4'},body:b.kind==='photo'?Buffer.from('fixture-original-photo'):mp4Fixture});
  }
  if(downloadFixture&&url.pathname.includes('/storage/v1/object/')&&url.pathname.includes(photoId))return route.fulfill({status:200,headers:{...headers,'content-type':'image/webp'},body:Buffer.from('UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA','base64')});
  if(url.pathname==='/rest/v1/categories'){const c={id:item.category_id,name:'Busana Muslim',slug:'busana-muslim',is_visible:true};return reply(200,url.searchParams.has('slug')?c:[c]);}
  if(url.pathname==='/functions/v1/ootd-caption'){if(req.postDataJSON()?.action==='import_product')return reply(200,{title:'Gamis wanita fixture',description:'Gamis berpotongan longgar.',price:90000,link:item.affiliate_url,category:'Busana Muslim',audience:'women',source:'groq',description_source:'ai'});if(req.postDataJSON()?.action==='research_product'){assert.equal(req.postDataJSON().affiliate_url,item.affiliate_url,'research must use the current marketplace URL');assert.equal(req.postDataJSON().product_id,item.id);assert.deepEqual(req.postDataJSON().assets,[]);return reply(200,{description:'Deskripsi rapi dari fakta admin',title:null,price:null,sizes:['M','L'],colors:['Hitam'],facts:[{kind:'material',value:'Rayon',quote:'Bahan Rayon',source:'url'}],link_status:'retrieved',photo_status:'not_requested',canonical_url:'https://shopee.co.id/product/123/456',cached:false});}if(req.postDataJSON()?.action==='market_queue')return reply(200,{items:[]});if(req.postDataJSON()?.action==='inspect_market'){marketCount++;return reply(200,marketCount===1?{link_status:'unavailable',market_data:{price:null,sizes:[],colors:[],description:null}}:{link_status:'retrieved',market_data:{price:90000,sizes:['M','L'],colors:['Hitam'],description:'Deskripsi fixture'}});}if(req.postDataJSON()?.action==='classify')return reply(429,{error:'Kuota AI tercapai'});captionCount++;return reply(200,{text:'Caption fixture '+captionCount+' #afiliasi',grounded:false});}
  return reply(200,[]);
 });
 await page.goto(studio+'/?halaman=produk');
 await page.getByRole('heading',{name:'Masuk admin'}).waitFor();
 await page.getByLabel('Email',{exact:true}).fill(user.email);
 await page.getByLabel('Kata sandi',{exact:true}).fill('fixture-password');
 await page.getByRole('button',{name:'Masuk',exact:true}).click();
 await page.getByRole('heading',{name:'Produk',exact:true}).waitFor();
 assert.ok(await page.evaluate(()=>!!sessionStorage.getItem('ootd-studio-auth-v1')));
 assert.equal(await page.evaluate(()=>localStorage.getItem('ootd-studio-auth-v1')),null);
 await page.reload();await page.getByRole('heading',{name:'Produk',exact:true}).waitFor();
 assert.equal(await page.getByRole('heading',{name:'Masuk admin'}).count(),0);
 assert.match(page.url(),/halaman=produk/);
 await page.locator('.studio-product-card').first().waitFor();
 const productViewport=page.viewportSize();
 for(const [width, expected] of [[390,'bottom'],[768,'rail'],[1440,'sidebar']]){
  await page.setViewportSize({width,height:900});
  const nav=page.getByRole('navigation',{name:'Navigasi admin'});
  assert.equal(await nav.getByRole('button',{name:'Produk',exact:true}).getAttribute('aria-current'),'page');
  const layout=await nav.evaluate(el=>{
   const box=el.getBoundingClientRect();
   return getComputedStyle(el).position==='fixed'&&box.width>innerWidth*.9?'bottom':box.width<80?'rail':'sidebar';
  });
  assert.equal(layout,expected,'Studio navigation at '+width+'px');
  assert.ok(await page.locator('.studio-product-card').first().getByText('Aktif',{exact:false}).isVisible());
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Studio product overflow at '+width+'px');
 }
 await page.setViewportSize(productViewport);
 await page.context().grantPermissions(['clipboard-read','clipboard-write'],{origin:studio});
 await page.getByRole('button',{name:'Caption Produk fixture',exact:true}).click();
 await page.getByRole('heading',{name:'Salin Caption Afiliasi',exact:true}).waitFor();
 await page.getByRole('button',{name:'Salin link afiliasi',exact:true}).click();
 assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),item.affiliate_url);
 const field=page.getByRole('textbox',{name:'Caption siap salin'});
 const tabs=page.locator('.caption-tabs button');
 assert.deepEqual((await tabs.allTextContents()).map(x=>x.trim()),['Shopee Video','Komentar','Threads','TikTok','Facebook','Instagram']);
 assert.equal(await tabs.first().getAttribute('aria-pressed'),'true');
 const initial=await field.inputValue();
 assert.ok(initial.length>0&&initial.length<=150&&!/afiliasi|affiliate|komisi|\biklan\b/i.test(initial));
 assert.match(initial,/#OutfitOfTheDeen/);
  assert.match(initial,/#ProdukFixture/);
 assert.equal(captionCount,0,'opening and copying a link must not generate a caption');
 await page.getByRole('button',{name:'Komentar',exact:true}).click();
 assert.match(await field.inputValue(),/#OutfitOfTheDeen/);
 assert.ok((await field.inputValue()).includes('#ProdukFixture'));
  assert.doesNotMatch(await field.inputValue(),/afiliasi|affiliate/i);
  assert.ok((await field.inputValue()).trim().split(/\s+/).length>=25);
 await tabs.nth(2).click();
 const threadsVideo=await field.inputValue();
 assert.ok(threadsVideo.length>0&&threadsVideo.length<=500);
 assert.doesNotMatch(threadsVideo,/#|afiliasi/i);
 const footer='Beli di sini: '+item.affiliate_url+'\n\nLihat pilihan lainnya di OOTD: https://ootd.web.id/?produk='+item.slug;
 assert.ok(threadsVideo.endsWith(footer));
 await page.getByRole('button',{name:'Salin caption',exact:true}).click();
 await page.getByText('Tersalin. Versi berikutnya siap.',{exact:true}).waitFor();
 assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),threadsVideo);
 assert.notEqual(await field.inputValue(),threadsVideo);
 await page.waitForFunction(()=>document.querySelector('#affiliate-content')?.getAttribute('data-caption-revision')==='1');
 assert.equal(captionCount,0);
 await page.getByRole('button',{name:'Facebook',exact:true}).click();
 const fb=await field.inputValue();
 assert.ok(fb.includes(footer+'\n\n#'));
  assert.doesNotMatch(fb,/afiliasi|affiliate/i);
 await page.getByRole('button',{name:'Instagram',exact:true}).click();
 assert.doesNotMatch(await field.inputValue(),/afiliasi|affiliate|komisi/i);
  assert.doesNotMatch(await field.inputValue(),/afiliasi|affiliate/i);
 await page.getByRole('button',{name:'Shopee Video',exact:true}).click();
 assert.equal(await field.inputValue(),initial);
 assert.equal(captionCount,0,'switching tabs never consumes generation quota');
 await page.getByRole('button',{name:'Salin caption',exact:true}).click();
 await page.getByText('Tersalin. Versi berikutnya siap.',{exact:true}).waitFor();
 assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),initial);
 const next=await field.inputValue();
 assert.ok(next!==initial&&next.length<=150,'successful copy rotates to an immediately ready version');
  assert.doesNotMatch(next,/afiliasi|affiliate/i);
 await page.waitForFunction(()=>document.querySelector('#affiliate-content')?.getAttribute('data-caption-revision')==='2');
 await page.getByRole('button',{name:'Buat ulang caption',exact:true}).click();
 assert.notEqual(await field.inputValue(),next);
 assert.ok((await field.inputValue()).length<=150);
 await page.getByRole('button',{name:'Facebook',exact:true}).click();
 assert.equal(await field.inputValue(),fb);
 assert.ok(captionCount<=1,'only the successful copy may request one spare');
 await page.getByRole('button',{name:'Shopee Video',exact:true}).click();
 const retained=await field.inputValue();
 await page.getByRole('button',{name:'Tutup',exact:true}).click();
 await page.getByRole('button',{name:'Caption Produk fixture',exact:true}).click();
 assert.equal(await field.inputValue(),retained,'ready variant survives modal reopen');
 assert.equal(await page.getByRole('button',{name:'Salin caption + link afiliasi',exact:true}).count(),0);
 await page.getByRole('button',{name:'Tutup',exact:true}).click();
 await page.getByRole('button',{name:'Salin link afiliasi Produk fixture',exact:true}).click();
 assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),item.affiliate_url);
 await page.getByRole('button',{name:'Opsi Produk fixture',exact:true}).click();
 await page.getByRole('button',{name:'Edit produk',exact:true}).waitFor();
 await page.keyboard.press('Escape');
 assert.equal(await page.getByRole('button',{name:'Edit produk',exact:true}).count(),0);
 await page.getByRole('button',{name:'Opsi Produk fixture',exact:true}).click();
 await page.getByRole('button',{name:'Opsi Produk fixture',exact:true}).click();
 assert.equal(await page.getByRole('button',{name:'Edit produk',exact:true}).count(),0);
 await page.getByRole('button',{name:'Opsi Produk fixture',exact:true}).click();
 await page.getByRole('button',{name:'Periksa harga & data',exact:true}).click();
 await page.getByRole('heading',{name:'Rekomendasi data marketplace'}).waitFor();
 await page.getByText('URL atau data produk tidak terverifikasi. Data lama dipertahankan.',{exact:true}).waitFor();
 assert.equal(marketWrites,0);
 await page.getByRole('button',{name:'Periksa ulang data'}).click();
 await page.getByRole('button',{name:'Terapkan pilihan'}).waitFor();
 assert.equal(marketWrites,0,'AI must not overwrite price before approval');
 assert.equal(await page.getByRole('button',{name:'Terapkan pilihan'}).isDisabled(),true,'market review requires explicit field selection');
 await page.locator('.market-review-row').filter({hasText:'Harga Rp90.000'}).locator('input[type=checkbox]').check();
 await page.getByRole('button',{name:'Terapkan pilihan'}).click();
 await page.getByText('Data marketplace diperbarui.',{exact:true}).waitFor();
 assert.equal(marketWrites,1);assert.equal(item.price,90000);
 await page.getByRole('button',{name:'Opsi Produk fixture',exact:true}).click();
 downloadFixture=true;Object.assign(item,{video_path:videoPath,video_paths:[videoPath]});
 await page.getByRole('button',{name:'Unduh Media Produk fixture',exact:true}).click();
 await page.getByRole('heading',{name:'Unduh Media',exact:true}).waitFor();
 const photoChoice=page.getByRole('checkbox',{name:'Pilih Foto 1 · Sampul',exact:true}),videoChoice=page.getByRole('checkbox',{name:'Pilih Video 1',exact:true});
 await photoChoice.waitFor();assert.equal(await photoChoice.isChecked(),true);assert.equal(await videoChoice.isChecked(),true);
 await photoChoice.uncheck();
 const videoDownload=page.waitForEvent('download');await page.getByRole('button',{name:'Unduh 1 media',exact:true}).click();const videoFile=await videoDownload;
 assert.match(videoFile.suggestedFilename(),/\.mp4$/);assert.deepEqual(fs.readFileSync(await videoFile.path()),mp4Fixture);
 await page.getByText(/1 media siap diunduh/).waitFor();
 await photoChoice.check();
 const zipDownload=page.waitForEvent('download');await page.getByRole('button',{name:'Unduh 2 media (ZIP)',exact:true}).click();const zipFile=await zipDownload;
 assert.match(zipFile.suggestedFilename(),/-media\.zip$/);const archive=fs.readFileSync(await zipFile.path());assert.equal(archive.readUInt32LE(0),0x04034b50);assert.ok(archive.includes(Buffer.from('fixture-original-photo')));assert.ok(archive.includes(mp4Fixture));
 assert.deepEqual(masterRequests,['video','photo','video']);
 await page.getByText(/2 media siap diunduh/).waitFor();
 await page.getByRole('button',{name:'Tutup',exact:true}).click();
 downloadFixture=false;Object.assign(item,{video_path:null,video_paths:[]});
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 await page.screenshot({path:'browser-evidence/studio-affiliate-mobile.png',fullPage:true});
 await page.setViewportSize({width:1440,height:900});await page.screenshot({path:'browser-evidence/studio-affiliate-desktop.png',fullPage:true});
 assert.equal(await page.getByRole('button',{name:'Outfit set',exact:true}).count(),0);
 assert.equal(await page.locator('.studio-product-grid.is-list').count(),0,'gallery is the initial view');
 await page.getByRole('button',{name:'Tampilan daftar',exact:true}).click();
 assert.equal(await page.locator('.studio-product-grid.is-list').count(),1);
 await page.getByRole('button',{name:'Tampilan grid',exact:true}).click();
 assert.equal(await page.locator('.studio-product-grid.is-list').count(),0);
 await page.getByRole('button',{name:'Opsi Produk fixture',exact:true}).click();await page.getByRole('button',{name:'Edit produk',exact:true}).click();
 await page.setViewportSize({width:360,height:800});
 uploadFixture=true;uploadDenied=true;
 // The exact upload control, not a replacement input. Wait for initial gallery
 // load and use the enabled locator for the actual selection (no readiness race).
 const uploadVideoInput=page.locator('.studio-video input[type=file]:enabled');
 await uploadVideoInput.waitFor({state:'visible',timeout:30000});
 assert.equal(await page.getByRole('status').filter({hasText:'Memproses galeri…'}).count(),0);
 const deniedResponse=page.waitForResponse(r=>r.request().method()==='POST'&&r.url().includes('/storage/v1/object/ootd-media-masters/'));
 await uploadVideoInput.setInputFiles({name:'uji-video.mp4',mimeType:'video/mp4',buffer:mediaFixtures.leading});
 assert.equal((await deniedResponse).status(),403,'the actual master upload must reach the denied storage fixture');
 await page.getByText('Upload gagal',{exact:true}).waitFor();
 assert.equal(uploadWrites,0);assert.equal(uploadedObjects.size,0);
 assert.equal(await page.locator('.video-upload-progress [role=alert]').textContent(),'Izin upload ditolak. Masuk ulang atau periksa akses Studio.');
 uploadDenied=false;
 await page.locator('.video-upload-progress').getByRole('button',{name:'Coba lagi',exact:true}).click();
 await page.getByText('Upload berhasil',{exact:true}).waitFor();
 assert.equal(uploadWrites,1);assert.equal(uploadedObjects.size,2);assert.equal(await page.locator('.video-upload-progress progress').getAttribute('value'),'100');
 assert.match(item.video_path,/\.mp4$/);assert.equal(item.video_paths.length,1);
 await page.screenshot({path:'browser-evidence/studio-video-upload-success.png',fullPage:true});
 // A failed encoder must not replace the existing web video with a heavy original.
 const oldVideoPath=item.video_path;
 await page.setViewportSize({width:1440,height:900});
 const largeSource=mediaFixtures.large;
 await page.evaluate(()=>{window.__oldEncoderSupport=MediaRecorder.isTypeSupported;MediaRecorder.isTypeSupported=()=>false;});
 try{
  const replaceInput=page.locator('.studio-video-row input[type=file]:enabled').first();
  await replaceInput.waitFor({state:'attached'});
  await replaceInput.setInputFiles({name:'uji-video-besar.mp4',mimeType:'video/mp4',buffer:largeSource});
  await page.getByText(/Video etalase maksimal 5 MB/).waitFor();
  assert.equal(uploadWrites,1);assert.equal(item.video_path,oldVideoPath);assert.equal(uploadedObjects.size,2);
 }finally{await page.evaluate(()=>{MediaRecorder.isTypeSupported=window.__oldEncoderSupport;delete window.__oldEncoderSupport;});}
 // Both direct cross-origin transfers fail; same-origin Studio relay must recover.
 uploadNetworkFailures=2;
 const webmInput=page.locator('.studio-video-row input[type=file]:enabled').first();
 await webmInput.waitFor({state:'attached'});
 await webmInput.setInputFiles({name:'uji-video.webm',mimeType:'video/webm',buffer:mediaFixtures.webm});
 await page.getByText('Video berhasil diganti.',{exact:true}).waitFor();
 assert.equal(uploadNetworkFailures,0);assert.equal(relayWrites,2);assert.equal(uploadWrites,2);assert.match(item.video_path,/\.webm$/);
 assert.ok(uploadedObjects.get('/storage/v1/object/product-videos/'+item.video_path)===mediaFixtures.webm.length);
 assert.equal(await page.locator('.video-upload-progress progress').getAttribute('value'),'100');
 uploadFixture=false;
 await page.getByLabel('Info produk',{exact:true}).fill('Gamis wanita fixture\nRp90.000\n'+item.affiliate_url);
 await page.getByRole('button',{name:'Generate',exact:true}).click();
 await page.getByText('Rekomendasi kategori: Busana Muslim',{exact:false}).waitFor();
 assert.equal(await page.getByLabel('Nama produk',{exact:true}).inputValue(),'Gamis wanita fixture');
 assert.equal(await page.getByLabel('Harga (Rp)',{exact:true}).inputValue(),'90000');
 assert.equal(await page.getByLabel('Deskripsi produk',{exact:true}).inputValue(),'Gamis berpotongan longgar.');
 assert.equal(productWrites,0);
 await page.getByLabel('Deskripsi produk',{exact:true}).fill('Contoh fakta admin');
 await page.getByRole('button',{name:'Riset Produk',exact:true}).click();
 await page.getByRole('button',{name:'Terapkan pilihan',exact:true}).waitFor();
 assert.equal(await page.getByLabel('Deskripsi produk',{exact:true}).inputValue(),'Contoh fakta admin','suggestion must not overwrite form before approval');
 await page.getByText(/Tautan: Bukti ditemukan/).waitFor();
 await page.getByText('Bahan: Rayon',{exact:true}).waitFor();
 assert.equal(await page.getByRole('button',{name:'Terapkan pilihan',exact:true}).isDisabled(),true,'no fields are selected by default');
 await page.locator('section[aria-label="Hasil riset produk"] label.market-review-row').filter({hasText:'Deskripsi rapi dari fakta admin'}).locator('input[type=checkbox]').check();
 await page.locator('section[aria-label="Hasil riset produk"] label.market-review-row').filter({hasText:'M, L'}).locator('input[type=checkbox]').check();
 await page.getByLabel('Tautan afiliasi',{exact:true}).fill('https://s.shopee.co.id/changed-fixture');
 assert.equal(await page.getByRole('button',{name:'Terapkan pilihan',exact:true}).isDisabled(),true,'stale marketplace link must block applying researched facts');
 await page.getByLabel('Tautan afiliasi',{exact:true}).fill(item.affiliate_url);
 await page.getByLabel('Deskripsi produk',{exact:true}).fill('Edit manual terbaru');
 membershipFail=true;await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
 await page.getByRole('heading',{name:'Memulihkan koneksi Studio'}).waitFor({timeout:20000});
 assert.ok(await page.evaluate(()=>!!sessionStorage.getItem('ootd-studio-auth-v1')),'transient failure must retain session');
 membershipFail=false;await page.evaluate(()=>window.dispatchEvent(new Event('online')));
 await page.getByLabel('Deskripsi produk',{exact:true}).waitFor({state:'visible'});
 assert.equal(await page.getByLabel('Deskripsi produk',{exact:true}).inputValue(),'Edit manual terbaru','unsaved form survives reconnect');
 user401Once=true;const beforeRefresh=refreshCount;await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
 for(let i=0;i<40&&refreshCount===beforeRefresh;i++)await page.waitForTimeout(250);
 assert.ok(refreshCount>beforeRefresh,'expired access token refreshed');
 await page.getByLabel('Deskripsi produk',{exact:true}).waitFor({state:'visible'});
 assert.equal(await page.getByRole('button',{name:'Terapkan pilihan',exact:true}).isDisabled(),true,'stale suggestion cannot overwrite manual edits');
 await page.getByLabel('Deskripsi produk',{exact:true}).fill('Contoh fakta admin');
 await page.getByRole('button',{name:'Terapkan pilihan',exact:true}).click();
 assert.equal(await page.getByLabel('Deskripsi produk',{exact:true}).inputValue(),'Deskripsi rapi dari fakta admin');
  assert.equal(await page.locator('input[name=sizes]').inputValue(),'M, L');assert.equal(productWrites,0,'research applies only to the editor until saved');
 await page.getByLabel('Nama produk',{exact:true}).fill('Gamis wanita fixture');await page.getByRole('button',{name:'Simpan perubahan',exact:true}).click();
 await page.getByRole('status').filter({hasText:'Produk disimpan. Kategori ditentukan dari kata kunci produk.'}).waitFor();
 await page.getByRole('button',{name:'Tutup notifikasi',exact:true}).click();
 assert.equal(await page.getByText('Produk disimpan. Kategori ditentukan dari kata kunci produk.',{exact:true}).count(),0);
 assert.equal(productWrites,1);assert.equal(item.name,'Gamis wanita fixture');assert.deepEqual(item.sizes,['M','L']);assert.deepEqual(item.colors,[]);
 await page.locator('.studio-product-grid:not(.is-list) .studio-product-card').first().waitFor();
 await page.getByRole('button',{name:'Opsi Gamis wanita fixture',exact:true}).click();
 await page.getByRole('button',{name:'Edit produk',exact:true}).click();
 // Simulate another administrator updating the database after this editor read the row.
 item.updated_at='2026-12-01T08:01:00Z';await page.getByLabel('Harga (Rp)',{exact:true}).fill('95000');await page.getByRole('button',{name:'Simpan perubahan',exact:true}).click();await page.getByText('Produk berubah atau gagal disimpan. Muat ulang sebelum mencoba lagi.',{exact:true}).waitFor();assert.equal(productWrites,1);assert.equal(item.price,90000);
 await page.getByRole('button',{name:'Kembali',exact:true}).click();
  await page.getByRole('dialog').waitFor();
  await page.getByRole('dialog').getByRole('button',{name:'Batal',exact:true}).click();
  assert.equal(await page.getByRole('dialog').count(),0);
  await page.getByRole('button',{name:'Kembali',exact:true}).click();
  await page.getByRole('dialog').getByRole('button',{name:'Tinggalkan editor',exact:true}).click();
  assert.ok(await page.evaluate(()=>Object.keys(localStorage).some(k=>k.startsWith('ootd:editor:')&&JSON.parse(localStorage.getItem(k)).price===95000)));
  await page.getByRole('button',{name:'Akun saya',exact:true}).waitFor();
 await page.setViewportSize({width:360,height:800});
 await page.getByRole('button',{name:'Akun saya',exact:true}).click();
 assert.equal(await page.getByRole('button',{name:'Kelola akun',exact:true}).count(),1,'owner can manage accounts');
 await page.getByRole('button',{name:'Keluar',exact:true}).click();
 await page.getByRole('heading',{name:'Masuk admin'}).waitFor();
 assert.equal(await page.evaluate(()=>sessionStorage.getItem('ootd-studio-auth-v1')),null);
 user.email='fixture@example.invalid';
 await page.reload();await page.getByRole('heading',{name:'Masuk admin'}).waitFor();
 await page.getByLabel('Email',{exact:true}).fill(user.email);await page.getByLabel('Kata sandi',{exact:true}).fill('fixture-password');await page.getByLabel('Tetap masuk di perangkat ini').check();await page.getByRole('button',{name:'Masuk',exact:true}).click();
 await page.locator('.studio-product-card').first().waitFor();
 assert.ok(await page.evaluate(()=>!!localStorage.getItem('ootd-studio-auth-v1')),'trusted device saves session');
 assert.equal(await page.evaluate(()=>sessionStorage.getItem('ootd-studio-auth-v1')),null);
 await page.evaluate(()=>sessionStorage.clear());await page.reload();await page.locator('.studio-product-card').first().waitFor();
 await page.getByRole('button',{name:'Produk & Copas',exact:true}).waitFor();
 assert.equal(await page.getByRole('button',{name:'Konten',exact:true}).count(),0,'contributor cannot access automation navigation');
 assert.equal(await page.getByRole('button',{name:'Opsi '+item.name,exact:true}).count(),0,'published product cannot be edited or downloaded');
 await page.getByRole('button',{name:'Caption '+item.name,exact:true}).click();
 await page.getByRole('heading',{name:'Salin Caption Afiliasi',exact:true}).waitFor();
 await page.getByRole('button',{name:'Tutup',exact:true}).click();
 await page.getByRole('button',{name:'Tambah produk',exact:true}).click();
 await page.getByRole('heading',{name:'Tambah produk',exact:true}).waitFor();
 assert.equal(await page.getByRole('button',{name:'Tayangkan',exact:true}).count(),0,'contributor cannot publish');
 assert.equal(await page.getByRole('button',{name:'Simpan draf',exact:true}).count(),1);
 await page.getByRole('button',{name:'Kembali',exact:true}).click();
 await page.getByRole('button',{name:'Akun saya',exact:true}).click();
 assert.equal(await page.getByRole('button',{name:'Kelola akun',exact:true}).count(),0,'contributor cannot manage accounts');
 await page.getByRole('button',{name:'Keluar',exact:true}).click();
 await page.getByRole('heading',{name:'Masuk admin'}).waitFor();
 assert.equal(await page.evaluate(()=>localStorage.getItem('ootd-studio-auth-v1')),null,'logout clears trusted-device session');
 await page.reload();await page.getByRole('heading',{name:'Masuk admin'}).waitFor();
 user.email='ootd.web.id@gmail.com';user.factors=[{id:'fixture-factor',factor_type:'totp',status:'verified',created_at:new Date().toISOString(),updated_at:new Date().toISOString()}];
 session.access_token=jwt.split('.')[0]+'.'+Buffer.from(JSON.stringify({sub:user.id,aud:'authenticated',role:'authenticated',aal:'aal1',amr:[{method:'password',timestamp:now}],exp:now+3600,iat:now})).toString('base64url')+'.'+jwt.split('.')[2];
 await page.getByLabel('Email',{exact:true}).fill(user.email);await page.getByLabel('Kata sandi',{exact:true}).fill('fixture-password');await page.getByRole('button',{name:'Masuk',exact:true}).click();
 await page.getByRole('heading',{name:'Produk',exact:true}).waitFor();
 overviewFixture=true;
 await page.getByRole('button',{name:'Ringkasan',exact:true}).click();
 const overviewStats=page.getByRole('region',{name:'Ringkasan operasional'});
 try{await overviewStats.waitFor({timeout:12000});}catch(error){
  throw new Error('Studio overview did not load: '+(await page.locator('#main-content').innerText()).slice(0,700),{cause:error});
 }
 const actionCenter=page.getByRole('region',{name:'Pusat tindakan',exact:true});
 await actionCenter.getByText('Konten fixture belum pasti',{exact:true}).waitFor();
 assert.match(await actionCenter.innerText(),/Jangan kirim ulang/);
 assert.equal(await actionCenter.locator('.ops-totals').count(),0,'overview avoids duplicate operational counters');
 const finished=page.locator('.studio-finished').filter({has:page.getByText('Sudah terbit',{exact:false})}).first();
 await finished.locator('summary').waitFor();
 await page.getByText('Laporan belum dapat dimuat. Coba lagi.',{exact:true}).waitFor();
 const published=finished.getByRole('button',{name:/Konten contoh terbit/});
 assert.equal(await published.isVisible(),false);
 await finished.locator('summary').click();await published.waitFor();
 await finished.locator('summary').click();
 overviewFixture=false;
 const overviewViewport=page.viewportSize();
 for(const width of [390,768,1440]){
  await page.setViewportSize({width,height:900});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Studio overview overflow '+width);
  await page.screenshot({path:'browser-evidence/studio-ringkasan-'+width+'.png'});
  await page.getByRole('button',{name:'Lainnya',exact:true}).click();
  const sheet=page.getByRole('dialog',{name:'Lainnya'});
  await sheet.waitFor();
  assert.ok(await sheet.getByRole('button',{name:'Pengaturan',exact:true}).isVisible());
  if(width===390)assert.ok(await sheet.evaluate(el=>Math.abs(el.getBoundingClientRect().bottom-innerHeight)<2));
  await page.screenshot({path:'browser-evidence/studio-lainnya-'+width+'.png'});
  await page.keyboard.press('Escape');
  await sheet.waitFor({state:'hidden'});
 }
 await page.setViewportSize(overviewViewport);
 await page.getByRole('button',{name:'Lainnya',exact:true}).click();
 await page.getByRole('dialog',{name:'Lainnya'}).getByRole('button',{name:'Analitik',exact:true}).click();
 await page.getByRole('heading',{name:'Analitik',exact:true}).waitFor();
 await page.getByRole('heading',{name:'Tren harian',exact:true}).waitFor();
 assert.ok(analyticsRequests>0);assert.equal(await page.locator('.analytics-stat').count(),4);
 assert.equal(await page.locator('.analytics-stat').first().locator('strong').textContent(),'88');
 const strategy=page.getByRole('region',{name:'Strategi funnel',exact:true});
 await strategy.getByRole('button',{name:'Muat ulang strategi',exact:true}).waitFor();
 await strategy.getByRole('button',{name:'Journal',exact:true}).click();
 assert.match(await strategy.innerText(),/BOFU 0%/);
 const social=page.getByRole('region',{name:'Social Intelligence',exact:true});
 const socialCards=page.locator('.social-platform-card');
 await socialCards.first().waitFor();assert.equal(await socialCards.count(),3);
 const fbSocial=page.getByRole('article',{name:'Facebook ringkasan'}),igSocial=page.getByRole('article',{name:'Instagram ringkasan'});
 assert.equal(await fbSocial.locator('.social-native-metric').filter({has:page.getByText('Reaksi',{exact:true})}).locator('strong').textContent(),'—');
 assert.equal(await igSocial.locator('.social-native-metric').filter({has:page.getByText('Suka',{exact:true})}).locator('strong').textContent(),'0');
 await page.getByLabel('Platform tren sosial',{exact:true}).selectOption('threads');
 await social.getByRole('button',{name:'Klik marketplace',exact:true}).click();
 assert.match(await social.locator('.analytics-day-detail').textContent(),/1 Klik marketplace/);
 await social.getByRole('slider',{name:'Hari tren sosial',exact:true}).fill('0');
 assert.match(await social.locator('.analytics-day-detail').textContent(),/0 Klik marketplace/);
 await page.getByLabel('Platform tren sosial',{exact:true}).selectOption('all');
 await social.getByRole('button',{name:'Terbit',exact:true}).click();

 await page.getByRole('button',{name:'7 hari',exact:true}).click();await page.waitForFunction(()=>document.querySelector('.analytics-period strong')&&document.querySelector('.analytics-period small')?.textContent.includes('7 hari'));
 await page.getByRole('slider',{name:'Detail tanggal',exact:true}).fill('0');assert.match(await page.locator('.analytics-trend').locator('.analytics-day-detail').textContent(),/0 tampilan/);
 await page.getByLabel('Kanal',{exact:true}).selectOption('google');await page.waitForFunction(()=>document.querySelector('.analytics-stat strong')?.textContent==='32');
 const download=page.waitForEvent('download');await page.getByRole('button',{name:'Unduh CSV',exact:true}).click();const csv=await download;assert.match(csv.suggestedFilename(),/^ootd-analytics-/);const stream=await csv.createReadStream(),chunks=[];for await(const chunk of stream)chunks.push(chunk);const exported=Buffer.concat(chunks).toString('utf8');assert.match(exported,/bukan laporan Google Analytics/);assert.match(exported,/Gamis Analytics fixture/);
 await page.getByLabel('Cari produk',{exact:true}).fill('tidak-ada-fixture');await page.getByText('Produk tidak ditemukan.',{exact:true}).waitFor();await page.getByLabel('Cari produk',{exact:true}).fill('');
 await page.getByRole('button',{name:'Klik',exact:true}).click();assert.equal(await page.locator('.analytics-view-line').count(),0);assert.equal(await page.locator('.analytics-click-line').count(),1);
 analyticsFail=true;await page.getByRole('button',{name:'Muat ulang',exact:true}).click();await page.getByRole('alert').filter({hasText:'Statistik belum dapat dimuat'}).waitFor();assert.equal(await page.locator('.analytics-stat strong').first().textContent(),'32','same-filter report survives failed refresh');analyticsFail=false;await page.getByRole('button',{name:'Coba lagi',exact:true}).click();await page.getByRole('heading',{name:'Tren harian',exact:true}).waitFor();
 await page.getByLabel('Kanal',{exact:true}).selectOption('pinterest');await page.getByText('Belum ada aktivitas tercatat pada pilihan ini.',{exact:true}).waitFor();assert.equal(await page.locator('.analytics-stat strong').first().textContent(),'0');
 await page.getByLabel('Kanal',{exact:true}).selectOption('');await page.waitForFunction(()=>document.querySelector('.analytics-stat strong')?.textContent==='88');
 for(const width of [320,390,768,1440]){await page.setViewportSize({width,height:900});for(const theme of ['light','dark']){const toggle=page.getByRole('button',{name:'Ganti tema',exact:true}),menu=page.getByRole('button',{name:'Menu Studio',exact:true});if(await page.locator('html').getAttribute('data-theme')!==theme){if(!await toggle.isVisible())await menu.click();await toggle.click();if(await menu.isVisible()&&await menu.getAttribute('aria-expanded')==='true')await menu.click();}assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'analytics overflow '+width);await page.screenshot({path:'browser-evidence/analytics-'+width+'-'+theme+'.png',fullPage:true});}}
 await page.setViewportSize({width:360,height:800});
 await page.goto(studio+'/?halaman=automasi');
 await page.getByRole('heading',{name:'Antrean konten',exact:true}).waitFor();
 await page.getByRole('button',{name:'Produk',exact:true}).click();await page.getByRole('button',{name:'Pembaruan harga',exact:true}).click();
 await page.getByRole('heading',{name:'Pembaruan produk otomatis',exact:true}).waitFor();
 assert.equal(await page.getByLabel('Usia awal produk (hari)',{exact:true}).inputValue(),'30');
 assert.equal(await page.getByLabel('Interval pemeriksaan (hari)',{exact:true}).inputValue(),'30');
 await page.getByLabel('Usia awal produk (hari)',{exact:true}).fill('45');await page.getByLabel('Jam pemeriksaan WIB',{exact:true}).fill('03:30');
 await page.getByRole('button',{name:'Simpan pengaturan sinkronisasi',exact:true}).click();
 await page.getByText('Pengaturan sinkronisasi disimpan.',{exact:true}).first().waitFor();
 for(const width of [320,360,390,768,1440]){await page.setViewportSize({width,height:900});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'sync overflow '+width);await page.screenshot({path:'browser-evidence/automation-sync-'+width+'.png',fullPage:true});}
 await page.setViewportSize({width:360,height:800});
 await page.getByRole('button',{name:'Lookbook',exact:true}).click();
 await page.getByRole('heading',{name:'Riwayat cover lama',exact:true}).waitFor();
 const legacyResults=page.locator('.cover-results').filter({has:page.getByRole('heading',{name:'Hasil gambar',exact:true})});
 await legacyResults.locator('.cover-result').first().waitFor();
 assert.equal(await legacyResults.locator('.cover-result').count(),5,'recent legacy results are bounded');
 assert.equal(await page.getByText('fixture-model',{exact:true}).first().isVisible(),false,'technical details stay collapsed');
 const review=page.getByRole('region',{name:'Lookbook Cloudflare'});
 await review.getByRole('button',{name:'Bandingkan foto',exact:true}).waitFor();
 assert.equal(await page.getByRole('button',{name:'Siapkan gambar',exact:true}).count(),0,'retired paid generator is removed');
 assert.equal(await page.getByRole('switch',{name:'Otomatis membuat cover AI'}).count(),0,'retired paid automation is removed');
 await review.getByRole('radio').first().waitFor();
 assert.ok(await review.getByRole('radio').first().isChecked(),'first original source selected automatically');
 assert.ok(await review.getByRole('button',{name:'Buat & terbitkan',exact:true}).isEnabled(),'valid first source enables preview');
 assert.equal(await review.getByLabel('Metode',{exact:true}).inputValue(),'cloudflare','AI is the default manual method');
 await review.getByLabel('Metode',{exact:true}).selectOption('cloudflare');
 await review.getByText('Edit latar dan pencahayaan dengan AI.',{exact:false}).waitFor();
 await review.getByLabel('Metode',{exact:true}).selectOption('preserve');
 await review.getByText('Komposisi persegi dengan ruang netral',{exact:false}).waitFor();
 await review.getByRole('radio').first().check();
 assert.ok(await review.getByRole('button',{name:'Buat & terbitkan',exact:true}).isEnabled());
 await review.getByRole('button',{name:'Bandingkan foto',exact:true}).click();
 await review.getByRole('img',{name:'Preview Lookbook',exact:true}).waitFor();
 const approve=review.getByRole('button',{name:'Setujui & jadikan foto utama',exact:true});
 assert.ok(await approve.isDisabled(),'explicit visual acceptance required');
 await review.getByRole('checkbox').check();assert.ok(await approve.isEnabled());
 await review.getByRole('checkbox').uncheck();assert.ok(await approve.isDisabled());
 assert.ok(coverRequests.length>0&&coverRequests.every(action=>['cover_status','free_status','free_sources','free_preview'].includes(action)),'review navigation consumes no generation quota and cannot publish');
 await page.getByRole('button',{name:'Lihat 1 hasil lainnya',exact:true}).click();assert.equal(await legacyResults.locator('.cover-result').count(),6);
 await page.getByRole('button',{name:'Tampilkan lebih sedikit',exact:true}).click();assert.equal(await legacyResults.locator('.cover-result').count(),5);
 for(const width of [320,390,768,1440]){await page.setViewportSize({width,height:900});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'cover workspace overflow '+width);await page.screenshot({path:'browser-evidence/cover-workspace-'+width+'.png',fullPage:true});}
 await page.setViewportSize({width:360,height:800});
 await page.getByRole('button',{name:'Konten',exact:true}).click();
 


 await page.getByRole('heading',{name:'Antrean konten',exact:true}).waitFor();
 assert.ok(await page.locator('.studio-publish-state').getByText('Publikasi manual',{exact:true}).isVisible());
 assert.ok(await page.locator('.studio-page-heading h1').evaluate(el=>getComputedStyle(el).fontFamily).then(font=>!font.includes('Georgia')),'Studio uses sans-serif headings');
 assert.ok(await page.locator('.studio-page-heading h1').evaluate(el=>parseFloat(getComputedStyle(el).fontSize)<=28),'compact page heading');
 await page.getByRole('button',{name:'Lainnya',exact:true}).click();
 await page.getByRole('dialog',{name:'Lainnya'}).getByRole('button',{name:'Pengaturan',exact:true}).click();await page.getByRole('button',{name:'Integrasi',exact:true}).click();
 await page.getByRole('heading',{name:'Integrasi akun',exact:true}).waitFor();assert.equal(await page.getByLabel('Kode authenticator',{exact:true}).count(),0);
 await page.getByRole('region',{name:'Integrasi media sosial'}).waitFor();

 assert.equal(await page.getByLabel('Access Token Meta',{exact:true}).count(),0);assert.equal(await page.locator('.social-connect-card').count(),1);assert.equal(await page.locator('.social-connect-account').count(),4);await page.getByRole('region',{name:'Koneksi Pinterest',exact:true}).getByText('Belum terhubung',{exact:true}).waitFor();await page.getByRole('button',{name:'Buka pengaturan Meta',exact:true}).click();await page.getByText('Konfigurasi lanjutan',{exact:true}).click();await page.getByRole('button',{name:'Token manual Meta',exact:true}).click();await page.getByLabel('Access Token Meta',{exact:true}).waitFor();assert.equal(await page.getByLabel('Access Token Meta',{exact:true}).getAttribute('type'),'password');await page.getByLabel('Access Token Meta',{exact:true}).fill('fixture-token-not-real');await page.getByLabel('Meta App Secret',{exact:true}).fill('00000000000000000000000000000000');await page.getByRole('button',{name:'Validasi & simpan',exact:true}).click();await page.getByRole('alert').filter({hasText:'Izin belum lengkap'}).waitFor();assert.equal(await page.getByLabel('Access Token Meta',{exact:true}).inputValue(),'fixture-token-not-real');await page.getByRole('button',{name:'Batal',exact:true}).click();assert.equal(await page.getByRole('alert').filter({hasText:'Izin belum lengkap'}).count(),0,'dismissed manual error must not pollute connection status');
 await page.getByRole('button',{name:'Kembali ke integrasi',exact:true}).click();
 await page.getByRole('button',{name:'Buka pengaturan Threads',exact:true}).click();
 await page.getByRole('button',{name:'Cek token Threads',exact:true}).click();
 await page.getByRole('status').filter({hasText:'Pemeriksaan terakhir mengalami gangguan'}).waitFor();
 assert.equal(await page.getByRole('region',{name:'Koneksi Threads',exact:true}).getByText('Valid saat diperiksa',{exact:true}).count(),1,'transient errors retain known good connection');
 assert.equal(await page.locator('.social-connect-health-warning').first().getAttribute('style'),null,'health warning must comply with Studio CSP');
 await page.getByRole('button',{name:'Cek token Threads',exact:true}).click();
 await page.getByText('Token tidak valid / kedaluwarsa',{exact:true}).waitFor();assert.equal(await page.getByText('Token tidak valid / kedaluwarsa',{exact:true}).getAttribute('data-tone'),'invalid');
 await page.getByText('Konfigurasi lanjutan',{exact:true}).click();
 await page.getByRole('button',{name:'Token manual Threads',exact:true}).click();
 const threadsToken=page.getByLabel('Threads Access Token',{exact:true});
 await threadsToken.waitFor();assert.equal(await threadsToken.getAttribute('type'),'password');
 await threadsToken.fill('fixture-threads-token');await page.getByLabel('Threads App Secret',{exact:true}).fill('00000000000000000000000000000000');
 await page.getByRole('button',{name:'Validasi & simpan Threads',exact:true}).click();
 await page.getByRole('alert').filter({hasText:'Token Threads ditolak'}).waitFor();
 await page.getByRole('button',{name:'Batal',exact:true}).click();assert.equal(await page.getByRole('alert').filter({hasText:'Token Threads ditolak'}).count(),0,'dismissed Threads manual error must not remain on the overview');
 await page.getByText('Konfigurasi lanjutan',{exact:true}).click();assert.equal(await page.locator('.social-connect-advanced').evaluate(el=>el.open),false);await page.getByRole('button',{name:'Kembali ke integrasi',exact:true}).click();for(const width of [320,390,768,1440]){await page.setViewportSize({width,height:900});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'integration overflow '+width);const padding=await page.locator('.social-connect-card').evaluate(el=>getComputedStyle(el).padding);assert.equal(padding,'0px','integration panel must override global padding '+width);}const integrationHeight=await page.locator('.social-connect').evaluate(el=>el.getBoundingClientRect().height);assert.ok(integrationHeight<650,'compact integration panel: '+integrationHeight+'px');
 await page.setViewportSize({width:360,height:800});
 await page.getByRole('button',{name:'Publikasi & suara',exact:true}).click();
 await page.getByRole('heading',{name:'Balasan pesan',exact:true}).waitFor();
 await page.getByText('Konfigurasi Webhook (Owner)',{exact:true}).click();
 await page.getByRole('button',{name:'Tampilkan konfigurasi',exact:true}).click();
 const verifyInput=page.getByLabel('Verify token',{exact:true});
 await verifyInput.waitFor();assert.equal(await verifyInput.getAttribute('type'),'password');
 await page.getByRole('button',{name:'Salin Callback URL',exact:true}).click();
 await page.getByText('Callback URL disalin.',{exact:true}).waitFor();
 assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),'https://example.invalid/webhook');
 await page.getByRole('button',{name:'Salin Verify Token',exact:true}).click();
 await page.getByText('Verify Token disalin.',{exact:true}).waitFor();
 assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),'fixture-token-not-a-secret');
 await page.getByRole('button',{name:'Tampilkan token',exact:true}).click();
 assert.equal(await verifyInput.getAttribute('type'),'text');
 await page.getByRole('button',{name:'Sembunyikan token',exact:true}).click();
 assert.equal(await verifyInput.getAttribute('type'),'password');
 await page.getByRole('button',{name:'Sembunyikan konfigurasi',exact:true}).click();
 assert.equal(await verifyInput.count(),0);
 await page.getByText('Konfigurasi Webhook (Owner)',{exact:true}).click();
 for(const name of ['Messenger','Instagram DM']){
  const mode=page.getByLabel('Mode pesan '+name,{exact:true});
  await mode.waitFor();assert.equal(await mode.inputValue(),'review');
  assert.equal(await mode.locator('option[value="auto"]').evaluate(option=>option.disabled&&option.hasAttribute('disabled')),true,'Auto Chat requires verified callback and inbound message');
 }
 await page.getByRole('button',{name:'Threads',exact:true}).click();
 await page.getByRole('heading',{name:'Strategi konten otomatis',exact:true}).waitFor();
 assert.equal(await page.getByLabel('Threads Access Token',{exact:true}).count(),0);
 assert.equal(await page.getByRole('button',{name:'Token manual Threads',exact:true}).count(),0);
  await page.getByRole('heading',{name:'Penerbitan Journal',exact:true}).waitFor();
  await page.getByLabel('Jam terbit WIB',{exact:true}).waitFor();
  assert.equal(await page.getByLabel('Jam terbit WIB',{exact:true}).inputValue(),'08:00');
  await page.getByRole('button',{name:'Jadwal otomatis',exact:true}).click();
 await page.getByRole('switch',{name:'Jadwalkan draf'}).check();await page.getByRole('button',{name:'Tambah jadwal'}).click();await page.getByLabel('Jam jadwal 5',{exact:true}).fill('15:30');await page.getByLabel('Jenis jadwal 5',{exact:true}).selectOption('text');await page.getByRole('button',{name:'Simpan pengaturan',exact:true}).click();await page.getByText('Jadwal disimpan.',{exact:true}).waitFor();assert.ok(await page.locator('.publication-month-grid button[data-custom=true][data-ready=true]').count()===1);await page.getByRole('button',{name:'Konten',exact:true}).click();await page.getByRole('button',{name:/Draf terjadwal uji/}).click();await page.getByLabel('Caption draf',{exact:true}).waitFor();await page.getByRole('region',{name:'Preview Facebook'}).waitFor();await page.getByRole('button',{name:'Edit draf',exact:true}).click();await page.getByLabel('Edit caption',{exact:true}).fill('Caption natural uji');await page.getByRole('button',{name:'Simpan draf',exact:true}).click();await page.getByText('Draf disimpan.',{exact:true}).waitFor();assert.match(await page.getByLabel('Caption draf',{exact:true}).inputValue(),/Caption natural uji/);await page.getByRole('button',{name:'Hapus draf',exact:true}).click();await page.getByRole('button',{name:'Ya, hapus draf',exact:true}).click();await page.getByText('Draf dihapus.',{exact:true}).waitFor();assert.equal(await page.getByRole('button',{name:/Draf terjadwal uji/}).count(),0);
 for(const width of [320,360,390,768]){await page.setViewportSize({width,height:800});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'automation overflow '+width);assert.deepEqual(await page.locator('#admin-navigation button').allTextContents(),['Ringkasan','Produk','Konten','Lainnya']);}
 await page.setViewportSize({width:360,height:800});await page.screenshot({path:'browser-evidence/studio-automation-mobile.png',fullPage:true});await page.setViewportSize({width:1440,height:900});await page.screenshot({path:'browser-evidence/studio-automation-desktop.png',fullPage:true});
 assert.deepEqual(errors,[]);
 console.log('PASS Cloudflare worker fixture: protected routes, session restoration, route preservation and logout');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
