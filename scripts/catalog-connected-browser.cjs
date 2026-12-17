const {chromium}=require('/tmp/ootd-browser/node_modules/playwright');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const config=require('../config/public-project.json');
const project=config.url,origin='https://ootd.web.id';
const id='11111111-1111-4111-8111-111111111111',second='22222222-2222-4222-8222-222222222222',photo='33333333-3333-4333-8333-333333333333',category='44444444-4444-4444-8444-444444444444';
const videoPath=id+'/66666666-6666-4666-8666-666666666666.webm';
const landscapePath=id+'/77777777-7777-4777-8777-777777777777.webm';
const products=[{id,video_path:videoPath,slug:'baju',name:'Baju Uji',audience:'women',price:99000,category_id:category,marketplace:'shopee',additional_marketplaces:['tokopedia','tiktok_shop','lazada'],note:'Catatan',sizes:['M'],colors:['Biru'],status:'active',price_checked_at:null,created_at:'2026-11-20T00:00:00Z',product_images:[{id:photo,alt:'Foto baju uji',position:0}]},{id:second,slug:'celana',name:'Celana Uji',audience:'men',price:120000,category_id:category,marketplace:'shopee',note:'',sizes:[],colors:[],status:'soldout',price_checked_at:null,created_at:'2026-11-21T00:00:00Z',product_images:[]}];
products.push(...Array.from({length:11},(_,i)=>({...products[1],id:'extra-'+i,slug:'extra-'+i,name:'Tambahan '+i,...(i<6?{audience:'women',status:'active'}:{}),created_at:'2026-11-19T00:00:00Z'})));
const looks=[{id:'55555555-5555-4555-8555-555555555555',slug:'set-uji',title:'Set Uji',description:'Set uji',cover_url:'/foto/'+photo,outfit_set_items:[{product_id:id,position:0,hotspot_x:50,hotspot_y:30},{product_id:second,position:1,hotspot_x:null,hotspot_y:null}]}];
const svg='<svg xmlns="http://www.w3.org/2000/svg" width="60" height="80"><rect width="60" height="80" fill="#ddd"/></svg>';

async function verifyFirstPaint(browser){
 const pages=await browser.newPage({viewport:{width:390,height:844}});
 const bundle=require('esbuild').buildSync({entryPoints:['cloudflare/seo-render.ts'],bundle:true,platform:'node',format:'cjs',write:false}).outputFiles[0].text;
 const mod={exports:{}};
 new Function('module','exports',bundle)(mod,mod.exports);
 const seed={categories:[{id:category,slug:'atasan',name:'Atasan'}],products:products.slice(0,2),settings:[],received:2};
 const {body}=mod.exports.renderSeoCatalog(seed,null);
 let release;
 const blocked=new Promise(resolve=>{release=resolve;});
 const root=path.resolve('out/catalog-preview');
 try{
  await pages.route(origin+'/**',async route=>{
   const pathname=new URL(route.request().url()).pathname;
   const file=path.resolve(root,'.'+(pathname==='/'?'/index.html':pathname));
   if(pathname==='/'){
    const html=fs.readFileSync(file,'utf8').replace('<div id="root"></div>',()=>'<div id="root">'+body+'</div><script id="ootd-initial-catalog" type="application/json">'+JSON.stringify(seed)+'</script>');
    return route.fulfill({contentType:'text/html',body:html});
   }
   if(pathname.startsWith('/thumb/'))return route.fulfill({contentType:'image/svg+xml',body:svg});
   if(!file.startsWith(root+path.sep)||!fs.existsSync(file))return route.fulfill({status:404});
   if(/\/main-[^/]+\.js$/.test(pathname))await blocked;
   return route.fulfill({path:file,contentType:file.endsWith('.js')?'text/javascript':'text/css'});
  });
  await pages.route(project+'/**',route=>route.fulfill({status:503,headers:{'access-control-allow-origin':origin}}));
  await pages.goto(origin+'/',{waitUntil:'commit'});
  await pages.waitForFunction(()=>{const grid=document.querySelector('.product-grid');return grid&&getComputedStyle(grid).gridTemplateColumns.split(' ').length===2;});
  const layout=()=>pages.evaluate(()=>({
   columns:getComputedStyle(document.querySelector('.product-grid')).gridTemplateColumns,
   width:document.querySelector('.card-media').getBoundingClientRect().width,
   overflow:document.documentElement.scrollWidth>innerWidth,
   searches:document.querySelectorAll('.site-header input[type=search]').length,
  }));
  const first=await layout();
  assert.equal(await pages.locator('[data-ootd-prerender] .fashion-card-price').count(),2);
  assert.ok((await pages.locator('.product-grid .product-photo').first().getAttribute('srcset')).endsWith(' 360w'));
  assert.doesNotMatch(await pages.locator('.product-grid .product-photo').first().getAttribute('srcset'),/size=full/);
  assert.equal(await pages.getByRole('heading',{name:'Etalase fashion',exact:true}).count(),0);
  release();
  await pages.locator('.product-grid .save[type=button]').first().waitFor();
  assert.deepEqual(await layout(),first,'mobile grid and search geometry match before and after JavaScript');
  assert.equal(first.searches,1);
  assert.equal(first.overflow,false);
 }finally{release();await pages.close();}
}
(async()=>{
 const browser=await chromium.launch();try{
 await verifyFirstPaint(browser);
 const page=await browser.newPage({viewport:{width:390,height:900}});
 let edgeRequests=0,fullPhotoRequests=0,buyRequests=0,unexpectedVisits=0,relatedRequests=0,videoFixture=null,landscapeFixture=null,portraitRequests=0;
 let releaseCategories,releaseLooks;const productsRequested=new Promise(resolve=>{releaseCategories=resolve;});const catalogRendered=new Promise(resolve=>{releaseLooks=resolve;});
 let failLaterPage=false,recommendationsOff=false;
 let initialCatalog=true;let warmGate=null;let latency=0;let fullPhotoGate=null;
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route(origin+'/**',async route=>{
  const name=new URL(route.request().url()).pathname;const root=path.resolve('out/catalog-preview');
  const file=path.resolve(root,'.'+(name==='/'?'/index.html':name));
  if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return route.fulfill({status:404});
  return route.fulfill({path:file,contentType:file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html; charset=utf-8'});
 });
 await page.route(project+'/**',async route=>{
  const req=route.request(),u=new URL(req.url()),p=u.pathname;
  const headers={'access-control-allow-origin':origin,'access-control-allow-headers':'apikey,authorization,content-type,x-client-info,range,range-unit,accept-profile','access-control-allow-methods':'GET, POST, OPTIONS','content-type':'application/json'};
  if(req.method()==='OPTIONS')return route.fulfill({status:204,headers});
  if(p.startsWith('/storage/v1/object/sign/product-videos/')){
   if(req.method()==='POST')return route.fulfill({status:200,headers,json:{signedURL:'/object/sign/product-videos/'+p.split('/product-videos/')[1]+'?token=test'}});
   const fixture=p.endsWith(landscapePath)?landscapeFixture:videoFixture;
   if(p.endsWith(videoPath))portraitRequests++;
   if(fixture)return route.fulfill({status:200,headers:{...headers,'content-type':'video/webm'},body:fixture});
   return route.fulfill({status:404,headers});
  }
  if(p.startsWith('/storage/v1/object/sign/'))return route.fulfill({status:200,contentType:'image/svg+xml',body:svg});
  if(p.includes('/api/kunjungan')){unexpectedVisits++;return route.fulfill({status:404,headers});}
  if(p.startsWith('/functions/v1/ootd-public/')){
   assert.equal(req.headers().apikey,config.publishableKey);
   if(p.includes('/go/')){buyRequests++;return route.fulfill({status:200,headers,json:{url:'https://shopee.co.id/item-uji'}});}
   edgeRequests++;if(p.includes('/foto/')&&!u.searchParams.has('size')){fullPhotoRequests++;if(fullPhotoGate)await fullPhotoGate;}return route.fulfill({status:200,headers,json:{url:project+'/storage/v1/object/sign/fashion-images/'+photo+(u.searchParams.get('size')==='small'?'-360.webp':'-1080.webp')+'?token=test',expires_in:300}});
  }
  const table=p.split('/').pop();
  if(table==='products'&&u.searchParams.has('id')){assert.equal(u.searchParams.get('id'),'neq.'+id);assert.equal(u.searchParams.get('category_id'),'eq.'+category);assert.equal(u.searchParams.get('limit'),'24');assert.equal(u.searchParams.get('status'),'eq.active');relatedRequests++;}
  if(warmGate&&['categories','products'].includes(table))await warmGate;
  if(latency&&['categories','products'].includes(table))await new Promise(resolve=>setTimeout(resolve,latency));
  if(initialCatalog&&table==='categories')await productsRequested;
  if(initialCatalog&&table==='products')releaseCategories();
  if(initialCatalog&&table==='outfit_sets')await catalogRendered;
  if(failLaterPage&&table==='products'&&Number(u.searchParams.get('offset'))>0)return route.fulfill({status:503,headers,json:{error:'fixture'}});
  const all={settings:[{key:'hero_title',value:'Pilihan fashion hari ini'},{key:'hero_description',value:'Kurasi produk pilihan fixture'},{key:'quick_filters',value:recommendationsOff?['disable_personal_recommendations']:[]}],categories:[{id:category,name:'Atasan',slug:'atasan'}],products,outfit_sets:looks}[table];
  if(table==='products'&&Number(u.searchParams.get('offset'))>0&&initialCatalog)await catalogRendered;
  const data=table==='products'?all.filter(p=>(!u.searchParams.has('slug')||'eq.'+p.slug===u.searchParams.get('slug'))&&(!u.searchParams.has('category_id')||'eq.'+p.category_id===u.searchParams.get('category_id'))&&(!u.searchParams.has('id')||'neq.'+p.id!==u.searchParams.get('id'))&&(!u.searchParams.has('status')||u.searchParams.get('status')!=='eq.active'||p.status==='active')).slice(Number(u.searchParams.get('offset')||0),Number(u.searchParams.get('offset')||0)+Number(u.searchParams.get('limit')||100)):all;
  if(!data)return route.fulfill({status:404,headers});
  return route.fulfill({status:200,headers,json:data});
 });
 await page.route('https://shopee.co.id/item-uji',route=>route.fulfill({body:'Marketplace fixture',contentType:'text/plain'}));
 await page.addInitScript(()=>{
  const inspect=()=>{
   if(document.querySelectorAll('input[type=search]').length>1)window.duplicateCatalogSearch=true;
  };
  new MutationObserver(inspect).observe(document,{childList:true,subtree:true});
 });
 await page.goto(origin+'/');
 await page.getByRole('heading',{name:'Baju Uji',exact:true}).waitFor();
 assert.equal(await page.locator('.product-grid article').count(),12);
 initialCatalog=false;releaseLooks();
 await page.waitForFunction(()=>!!localStorage.getItem('ootd-public-catalog-v3')); // proves the first catalog render cannot depend on the optional outfit response
 await page.evaluate(()=>localStorage.removeItem('ootd-public-catalog-v3'));
 failLaterPage=true;
 await page.reload();
 await page.getByText('Etalase belum dapat dimuat.',{exact:true}).waitFor();
 assert.equal(await page.locator('.product-grid article').count(),12,'a failed later page must preserve the first page');
 assert.equal(await page.evaluate(()=>!!window.duplicateCatalogSearch),false,'reload must never mount duplicate search inputs');
 failLaterPage=false;
 await page.reload();
 await page.waitForFunction(()=>!!localStorage.getItem('ootd-public-catalog-v3'));
 assert.equal(await page.locator('.shelf-heading').evaluate(el=>el.getBoundingClientRect().height<=1),true,'mobile opens directly on catalog');
 // Verify the deployed HTML can identify its exact build without an extra request.
 const revision=require('node:child_process').execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
 assert.equal(await page.locator('meta[name="ootd-build-revision"]').getAttribute('content'),revision);
 // Exercise the actual sentinel with reduced motion and a catalog beyond page one.
 await page.emulateMedia({reducedMotion:'reduce'});
 await page.locator('[data-catalog-sentinel="true"]').scrollIntoViewIfNeeded();
 await page.waitForFunction(()=>document.querySelectorAll('.product-grid article').length===13);
 assert.equal(await page.locator('[data-catalog-sentinel="true"]').count(),0,'final page removes the sentinel');
 assert.equal(await page.locator('.catalog-appended').first().evaluate(el=>getComputedStyle(el).animationName),'none');
 await page.emulateMedia({reducedMotion:'no-preference'});
 await page.evaluate(()=>window.scrollTo(0,0));
 // Restore the original initial window for the remaining regression checks.
 await page.evaluate(()=>localStorage.removeItem('ootd-public-catalog-v3'));
 await page.reload();
 await page.waitForFunction(()=>!!localStorage.getItem('ootd-public-catalog-v3'));


 
 await page.setViewportSize({width:1440,height:900});
 await page.locator('.shelf-heading h1').waitFor({state:'attached'});
 assert.ok(await page.locator('.shelf-heading').evaluate(el=>el.getBoundingClientRect().height<=180),'compact desktop hero');
 assert.equal(await page.locator('.catalog-controls>.fashion-audiences').count(),0,'audience choices live within Filter');
 assert.equal(await page.locator('.shelf-heading img').count(),0,'catalog title does not download a banner photo');
 // The approved v2 identity deliberately uses solid brand surfaces, not the old rose gradient.
 const surface=await page.evaluate(()=>{const body=getComputedStyle(document.body),header=getComputedStyle(document.querySelector('.site-header'));return {image:body.backgroundImage,body:body.backgroundColor,header:header.backgroundColor};});
 assert.deepEqual(surface,{image:'none',body:'rgb(249, 248, 244)',header:'rgb(249, 248, 244)'},'continuous cream surface without gradient or header seam');
 assert.equal(await page.getByRole('navigation',{name:'Navigasi utama'}).getByRole('link',{name:'Journal',exact:true}).getAttribute('href'),'/journal');
 assert.ok(await page.locator('.product-grid article').first().evaluate(el=>{const s=getComputedStyle(el);return s.borderTopWidth==='0px'&&s.boxShadow==='none';}),'editorial cards are borderless');
 assert.ok(await page.locator('.shelf-heading').evaluate(el=>['::before','::after'].every(p=>{const s=getComputedStyle(el,p);return s.content==='none'||s.content==='normal';})),'no background panel or decorative overlay can create a horizontal seam');
 fs.mkdirSync('browser-evidence',{recursive:true});await page.screenshot({path:'browser-evidence/hero-seamless-desktop.png'});
 await page.getByRole('button',{name:'Ganti tema'}).click();assert.equal(await page.locator('html').getAttribute('data-theme'),'dark');
 assert.deepEqual(await page.evaluate(()=>{const body=getComputedStyle(document.body),header=getComputedStyle(document.querySelector('.site-header'));return {image:body.backgroundImage,body:body.backgroundColor,header:header.backgroundColor};}),{image:'none',body:'rgb(29, 36, 33)',header:'rgb(29, 36, 33)'},'continuous ink surface in dark mode');
 await page.screenshot({path:'browser-evidence/hero-seamless-dark.png'});await page.getByRole('button',{name:'Ganti tema'}).click();
 await page.setViewportSize({width:360,height:900});
 assert.equal(await page.locator('.shelf-heading').evaluate(el=>el.getBoundingClientRect().height<=1),true);await page.screenshot({path:'browser-evidence/hero-seamless-mobile.png'});
 assert.ok(await page.locator('.site-header .nav-saved').isVisible());
 assert.equal(await page.locator('#looks').count(),0);
 assert.equal(await page.locator('.site-header a').filter({hasText:/Outfit set|Tentang/i}).count(),0);
 const footerNav=page.getByRole('navigation',{name:'Informasi'});
 assert.equal(await page.locator('.site-footer .footer-brand svg').getAttribute('viewBox'),'-4 -4 72 72');
 assert.equal(await page.locator('.site-footer .footer-brand svg circle[cx="50"][cy="14"][fill="#C4A26B"]').count(),1);
 assert.equal(await footerNav.getByRole('link').count(),5,'footer has five information links');
 assert.equal(await footerNav.getByRole('link',{name:'Journal'}).getAttribute('href'),'/journal');
 assert.equal(await footerNav.getByRole('link',{name:'Kontak',exact:true}).getAttribute('href'),'/?halaman=kontak');
 assert.equal(await page.locator('.site-footer a[href^="mailto:"]').count(),0,'email is only on the contact page');
 assert.ok(!(await page.locator('.site-footer').innerText()).includes('ootd.web.id@gmail.com'));
 assert.ok(await page.locator('.site-header .theme-toggle svg').isVisible());
 assert.ok(await page.getByRole('heading',{name:'Baju Uji',exact:true}).evaluate(el=>el.getBoundingClientRect().top<innerHeight));const image=page.getByAltText('Foto baju uji').first();await image.waitFor();
 await page.waitForFunction(()=>Array.from(document.images).some(i=>i.alt==='Foto baju uji'&&i.complete&&i.naturalWidth>0));
 const squarePhoto=page.locator('.product-grid .card-media img').first();await squarePhoto.waitFor();assert.deepEqual(await squarePhoto.evaluate(img=>{const r=img.getBoundingClientRect(),frame=img.parentElement.getBoundingClientRect();return {square:Math.abs(r.width-r.height)<=1,fills:Math.abs(r.width-frame.width)<=1&&Math.abs(r.height-frame.height)<=1,fit:getComputedStyle(img).objectFit};}),{square:true,fills:true,fit:'cover'});
 assert.ok(edgeRequests>0);assert.equal(fullPhotoRequests,0,'catalog must not request full-resolution photos before opening details');
 assert.match(await squarePhoto.getAttribute('src'),/-360\.webp/,'catalog uses a small derivative');
 // Real WebM fixture generated locally inside Chromium; no paid API or production media needed.
 const makeVideoFixture=async(width,height)=>Buffer.from(await page.evaluate(async({width,height})=>{
  const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;const ctx=canvas.getContext('2d');
  const stream=canvas.captureStream(15),recorder=new MediaRecorder(stream,{mimeType:'video/webm'}),chunks=[];
  const done=new Promise(resolve=>{recorder.onstop=resolve;});recorder.ondataavailable=e=>chunks.push(e.data);recorder.start();
  for(let i=0;i<8;i++){ctx.fillStyle=i%2?'#a64':'#ddd';ctx.fillRect(0,0,width,height);await new Promise(resolve=>setTimeout(resolve,80));}
  recorder.stop();await done;stream.getTracks().forEach(track=>track.stop());return Array.from(new Uint8Array(await new Blob(chunks,{type:'video/webm'}).arrayBuffer()));
 },{width,height}));
 videoFixture=await makeVideoFixture(90,160);
 await page.getByRole('button',{name:'Putar video Baju Uji',exact:true}).click();
 const video=page.locator('.catalog-video-dialog[open] video');await video.waitFor();
 await page.waitForFunction(()=>document.querySelector('.catalog-video-dialog[open] video')?.readyState>=2);
 const assertAspect=async(expected)=>{await page.waitForFunction(ratio=>{const v=document.querySelector('.catalog-video-dialog[open] video');if(!v||!v.videoWidth)return false;const rect=v.getBoundingClientRect();return Math.abs(v.videoWidth/v.videoHeight-ratio)<.01&&Math.abs(rect.width/rect.height-ratio)<.02;},expected);assert.equal(await video.evaluate(v=>getComputedStyle(v).objectFit),'contain','no crop or stretch');};
 await assertAspect(9/16);
 assert.equal(await video.evaluate(v=>v.muted),false,'explicit play defaults to sound on');
 const repeat=page.getByRole('button',{name:'Ulangi video',exact:true});assert.equal(await repeat.getAttribute('aria-pressed'),'true');assert.equal(await video.evaluate(v=>v.loop),true,'repeat enabled by default');await repeat.click();assert.equal(await video.evaluate(v=>v.loop),false);assert.equal(await repeat.getAttribute('aria-pressed'),'false');
 await page.getByRole('button',{name:'Matikan suara',exact:true}).click();assert.equal(await video.evaluate(v=>v.muted),true);await page.getByRole('button',{name:'Aktifkan suara',exact:true}).click();assert.equal(await video.evaluate(v=>v.muted),false);
 // Loop the short real fixture while checking the inactivity timeout.
 await repeat.click();await video.evaluate(v=>{v.currentTime=0;return v.play();});
 await page.locator('.catalog-video-dialog[open] .media-player[data-controls-visible=false]').waitFor();
 await page.locator('.catalog-video-dialog[open] .video-controls').waitFor({state:'hidden'});
 const dismiss=page.locator('.catalog-video-dialog[open] .catalog-video-dismiss');await dismiss.waitFor({state:'hidden'});
 // Touch input must reveal the overlay without interrupting playback.
 await video.dispatchEvent('click',{pointerType:'touch'});await page.locator('.catalog-video-dialog[open] .video-controls').waitFor();await dismiss.waitFor();
 await video.dispatchEvent('click',{pointerType:'touch'});await dismiss.waitFor({state:'hidden'});await video.dispatchEvent('click',{pointerType:'touch'});await dismiss.waitFor();
 assert.equal(await video.evaluate(v=>v.paused),false);
 await page.getByRole('button',{name:'Jeda video',exact:true}).click();
 await page.waitForTimeout(2700);
 assert.equal(await page.locator('.catalog-video-dialog[open] .video-controls').isVisible(),true,'paused video keeps controls accessible');
 assert.equal(await page.getByRole('dialog').count(),1);await page.getByRole('button',{name:'Tutup video Baju Uji',exact:true}).click();
 await page.locator('.catalog-video-dialog[open]').waitFor({state:'hidden'});assert.equal(await page.locator('.catalog-video-dialog video').count(),0,'closing disposes video');
 // Storage object paths are immutable; test cached replay and a distinct asset.
 await page.waitForFunction(async key=>!!(await (await caches.open('ootd-public-video-v2')).match(new URL('/__ootd_video_cache/'+key,location.origin))),videoPath);
 const beforeReplay=portraitRequests;
 await page.getByRole('button',{name:'Putar video Baju Uji',exact:true}).click();await video.waitFor();await assertAspect(9/16);
 assert.equal(await video.evaluate(v=>v.src.startsWith('blob:')),true,'replay uses local cache');
 assert.equal(portraitRequests,beforeReplay,'cached replay does not download again');
 await page.keyboard.press('Escape');await page.locator('.catalog-video-dialog[open]').waitFor({state:'hidden'});
 landscapeFixture=await makeVideoFixture(128,72);
 products[0].video_path=landscapePath;
 await page.evaluate(()=>localStorage.removeItem('ootd-public-catalog-v3'));
 await page.reload();await page.getByRole('heading',{name:'Baju Uji',exact:true}).waitFor();
 await page.waitForFunction(()=>!!localStorage.getItem('ootd-public-catalog-v3'));
 await page.getByRole('button',{name:'Putar video Baju Uji',exact:true}).click();await video.waitFor();await assertAspect(16/9);assert.equal(await video.evaluate(v=>v.loop&&!v.muted),true,'reopening resets defaults');await page.keyboard.press('Escape');await page.locator('.catalog-video-dialog[open]').waitFor({state:'hidden'});
 let releaseWarm;warmGate=new Promise(resolve=>{releaseWarm=resolve;});
 await page.reload();await page.getByRole('heading',{name:'Baju Uji',exact:true}).waitFor();
 const oldGate=releaseWarm;warmGate=null;oldGate();
 for(const [label,delay] of [['4G latency',150],['3G latency',400]]){
  latency=delay;await page.evaluate(()=>localStorage.removeItem('ootd-public-catalog-v3'));
  const started=Date.now();await page.reload();await page.getByRole('heading',{name:'Baju Uji',exact:true}).waitFor();
  assert.equal(await page.locator('.product-grid article').count(),12);
  console.log('PASS simulated '+label+' first products in '+(Date.now()-started)+' ms');
  await page.waitForFunction(()=>!!localStorage.getItem('ootd-public-catalog-v3'));
 }
 latency=0;
 await page.locator('.catalog-filter summary').click();await page.getByRole('button',{name:'Wanita',exact:true}).click();assert.equal(await page.locator('.product-grid article').count(),7);
 await page.getByRole('button',{name:'Pria',exact:true}).click();assert.equal(await page.locator('.product-grid article').count(),6);
 await page.getByRole('button',{name:'Semua gaya',exact:true}).click();assert.equal(await page.locator('.product-grid article').count(),12);await page.locator('.catalog-filter summary').click();
 await page.setViewportSize({width:1440,height:900});
 for(const width of [320,360,375,390,414,540,620,768,1440]){
  await page.setViewportSize({width,height:900});
  const layout=await page.evaluate(()=>{
   const search=document.querySelector('.catalog-search-row .header-search').getBoundingClientRect();
   const filter=document.querySelector('.catalog-search-row .catalog-filter summary').getBoundingClientRect();
   const footer=document.querySelector('.site-footer .footer-inner>nav');
   const mark=document.querySelector('.site-header .brand svg'),tagline=document.querySelector('.site-header .brand-subtitle'),nav=document.querySelector('.site-header .nav>nav');
   const logo=mark?.closest('.brand')?.getBoundingClientRect(),caption=tagline?.getBoundingClientRect(),navRect=nav?.getBoundingClientRect(),symbol=mark?.getBoundingClientRect();
   if(!logo||!caption||!navRect||!symbol)throw Error('Missing branded header');
   return {aligned:Math.abs(search.top+search.height/2-filter.top-filter.height/2)<3,
    noOverflow:document.documentElement.scrollWidth<=innerWidth+1,
    brandFits:caption.right<=logo.right+1&&logo.right<=navRect.left+1&&caption.width>0&&caption.left>=symbol.right-1&&Math.abs(symbol.width-symbol.height)<1&&symbol.width>30&&mark.getAttribute('viewBox')==='-4 -4 72 72'&&!!mark.querySelector('circle[cx="50"][cy="14"][fill="#C4A26B"]'),footerAligned:getComputedStyle(footer).alignItems==='center',footerOverflow:footer.scrollWidth>footer.clientWidth+1};
  });
  assert.ok(layout.brandFits,'brand caption fits and does not overlap navigation at '+width+'px');
  assert.ok(layout.aligned&&layout.noOverflow,'search and filter alignment at '+width+'px');
  assert.equal(await footerNav.getByRole('link').count(),5,'five footer links at every viewport');
  assert.equal(await page.locator('.site-footer a[href^="mailto:"]').count(),0);
  assert.ok(layout.footerAligned&&!layout.footerOverflow,'aligned footer without overflow at '+width+'px');
  const rects=await footerNav.locator('a').evaluateAll(links=>links.map(link=>{const r=link.getBoundingClientRect();return {x:r.left,right:r.right,y:r.top,bottom:r.bottom,width:r.width,height:r.height};}));
  for(const r of rects){assert.ok(r.x>=-1&&r.right<=width+1&&r.height>=44,'footer links fit viewport and remain tappable');}
  for(let i=0;i<rects.length;i++)for(let j=i+1;j<rects.length;j++){
   const a=rects[i],b=rects[j];assert.ok(a.right<=b.x+1||b.right<=a.x+1||a.bottom<=b.y+1||b.bottom<=a.y+1,'footer links do not overlap');
  }
  if(width<=620||width>=1440)assert.ok(rects.every(r=>Math.abs(r.y-rects[0].y)<=1),'all footer links share one row at '+width+'px');
  if(width<=620){
   assert.equal(await footerNav.evaluate(el=>getComputedStyle(el).flexWrap),'nowrap');
   assert.deepEqual(await footerNav.locator('a').evaluateAll(links=>links.map(link=>link.innerText.trim())),['Journal','Tentang','Privasi','Syarat','Kontak']);
   assert.equal(await footerNav.getByRole('link',{name:'Kebijakan Privasi',exact:true}).count(),1);
  }
 }
 await page.setViewportSize({width:1440,height:900});
 const search=page.getByRole('searchbox',{name:'Cari produk',exact:true});
 await search.click();
 const focusStyle=await search.evaluate(input=>{
  const wrapper=input.closest('.header-search');
  const style=getComputedStyle(wrapper);
  return {inner:getComputedStyle(input).outlineStyle,outer:style.borderColor,radius:style.borderTopLeftRadius};
 });
 assert.equal(focusStyle.inner,'none');
 assert.notEqual(focusStyle.outer,'rgba(0, 0, 0, 0)');
 assert.ok(parseFloat(focusStyle.radius)>0);
 await search.fill('Baju Uji');
 await page.waitForFunction(()=>new URL(location.href).searchParams.get('q')==='Baju Uji');
 assert.equal(await page.locator('.product-grid article').count(),1);
 await search.fill('cari Baju Uji maksimal Rp99.000');
 await page.waitForFunction(()=>new URL(location.href).searchParams.get('q')==='cari Baju Uji maksimal Rp99.000');
 assert.equal(await page.locator('.product-grid article').count(),1);
 await search.fill('Baju Uji di bawah Rp99.000');
 await page.waitForFunction(()=>new URL(location.href).searchParams.get('q')==='Baju Uji di bawah Rp99.000');
 assert.equal(await page.locator('.product-grid article').count(),0);
 await search.fill('');await page.waitForFunction(()=>!new URL(location.href).searchParams.get('q'));
 assert.ok(await page.locator('.catalog.wrap').evaluate(el=>el.getBoundingClientRect().width>=innerWidth-2));
 await page.setViewportSize({width:768,height:1180});
 const gridSwitch=page.locator('.catalog-grid-toggle'),gridColumns=()=>page.locator('.product-grid').evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length);
 await page.waitForFunction(()=>document.querySelector('.catalog-editorial')?.dataset.tabletColumns==='3');
 assert.equal(await gridColumns(),3);await gridSwitch.click();assert.equal(await gridColumns(),4);await gridSwitch.click();assert.equal(await gridColumns(),2);await gridSwitch.click();assert.equal(await gridColumns(),3);await gridSwitch.click();assert.equal(await gridColumns(),4);
 await page.reload();await page.getByRole('heading',{name:'Baju Uji',exact:true}).waitFor();assert.equal(await gridColumns(),4);
 await page.setViewportSize({width:390,height:900});assert.equal(await gridSwitch.isVisible(),false);assert.equal(await gridColumns(),2);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 await page.setViewportSize({width:768,height:1180});assert.equal(await gridColumns(),4,'tablet preference survives phone viewport');
 await page.setViewportSize({width:390,height:900});assert.equal(await gridColumns(),2);
 assert.equal(await page.getByRole('button',{name:'Terlaris',exact:true}).count(),0);
 // Multiple clicks in the same browser turn must preserve the last intended state.
 await page.getByRole('button',{name:'Simpan Baju Uji'}).evaluate(button=>{button.click();button.click();});
 await page.getByRole('button',{name:'Simpan Baju Uji',exact:true}).waitFor();
 assert.equal(await page.getByRole('button',{name:'Simpan Baju Uji',exact:true}).getAttribute('aria-pressed'),'false');
 await page.getByRole('button',{name:'Simpan Baju Uji'}).click();
 await page.getByRole('button',{name:'Tersimpan (1)'}).click();assert.equal(await page.locator('.product-grid article').count(),1);
 const collection=page.locator('.personal-collections');
 await collection.locator('summary').click();
 await collection.getByRole('textbox',{name:'Nama koleksi'}).fill('Gaya harian');
 await collection.getByRole('button',{name:'Buat',exact:true}).click();
 await collection.getByRole('checkbox',{name:'Baju Uji',exact:true}).check();
 await page.waitForFunction(()=>JSON.parse(localStorage.getItem('ootd-collections-v1')||'[]')[0]?.productIds.length===1);
 await collection.getByRole('button',{name:'Hapus koleksi',exact:true}).click();
 assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('ootd-collections-v1')||'[]')),[]);
 await collection.locator('summary').click();
 const lookFilter=page.locator('.catalog-filter');
 await lookFilter.locator('summary').click();
 assert.equal(await lookFilter.getByRole('button',{name:'Shop The Look',exact:true}).count(),0);
 assert.equal(await lookFilter.getByRole('button',{name:'Fashion Finder',exact:true}).count(),0);
 assert.equal(await lookFilter.getByRole('button',{name:'OOTD Stylist',exact:true}).count(),1,'public release uses existing Filter');
 assert.equal(await lookFilter.getByRole('checkbox').count(),0);
 assert.equal(await lookFilter.getByRole('option',{name:'Untukmu'}).count(),1);
 await lookFilter.getByRole('button',{name:'Tutup filter',exact:true}).click();
 let releaseFullPhoto;fullPhotoGate=new Promise(resolve=>{releaseFullPhoto=resolve;});
 await page.locator('.card-photo-link').first().click();await page.getByRole('dialog').waitFor();
 assert.ok(await page.locator('.product-dialog').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
 const quick=page.locator('.product-dialog[open]');
 try{
  await quick.locator('.detail-media .detail-preview-image').waitFor();
  await quick.evaluate(d=>Promise.all(d.getAnimations().map(a=>a.finished.catch(()=>{}))));
  const bounds=await quick.boundingBox();assert.ok(bounds);
  fullPhotoGate=null;releaseFullPhoto();
  await quick.locator('.detail-media .product-photo').waitFor();
  const final=await quick.boundingBox();assert.ok(final);
  assert.ok(Math.abs(bounds.width-final.width)<=1&&Math.abs(bounds.height-final.height)<=1,'quick view keeps its initial dimensions while loading');
 }finally{fullPhotoGate=null;releaseFullPhoto();}

 await quick.getByRole('button',{name:'Tutup',exact:true}).click();
 // Open an image link using the keyboard and restore focus when closing.
 const keyboardPhoto=page.locator('.product-grid').getByRole('link',{name:'Baju Uji',exact:true}).filter({has:page.locator('.catalog-image-frame')});
 await page.waitForFunction(()=>document.querySelector('.product-dialog')?.getAttribute('aria-label')==='Detail produk');
 await keyboardPhoto.press('Enter');
 await page.locator('.product-dialog[open]').waitFor();
 await page.keyboard.press('Escape');
 await page.locator('.product-dialog[open]').waitFor({state:'hidden'});
 await page.waitForFunction(()=>document.activeElement?.matches('.card-photo-link'));
 assert.equal(await keyboardPhoto.evaluate(el=>document.activeElement===el),true,'focus returns to the exact keyboard trigger');
 const verifyMarketplaceButtons=async(scope,columns)=>{
  const purchase=scope.locator('.marketplace-purchase');
  await purchase.getByRole('button',{name:'Beli di Shopee',exact:true}).waitFor();
  const layout=await purchase.evaluate(grid=>{
   const expected={shopee:'rgb(198, 64, 25)',tokopedia:'rgb(22, 113, 55)',tiktok_shop:'rgb(23, 23, 23)',lazada:'rgb(81, 66, 154)'};
   const items=[...grid.querySelectorAll('.marketplace-purchase-item')];
   const buttons=items.map(item=>item.querySelector('button'));
   const rects=buttons.map(button=>button.getBoundingClientRect());
   return {count:items.length,columns:getComputedStyle(grid).gridTemplateColumns.split(' ').length,
    branded:items.every((item,i)=>getComputedStyle(buttons[i]).backgroundColor===expected[item.dataset.marketplace]&&getComputedStyle(buttons[i]).color==='rgb(255, 255, 255)'&&buttons[i].querySelector('svg.marketplace-brand-icon[aria-hidden="true"]')),
    noOverflow:grid.scrollWidth<=grid.clientWidth+1&&buttons.every(button=>button.scrollWidth<=button.clientWidth+1&&button.scrollHeight<=button.clientHeight+1),
    equal:rects.every(r=>Math.abs(r.width-rects[0].width)<=1&&Math.abs(r.height-rects[0].height)<=1&&r.height>=44),
    aligned:rects.length===4&&Math.abs(rects[0].top-rects[1].top)<=1&&Math.abs(rects[2].top-rects[3].top)<=1};
  });
  assert.equal(layout.count,4);assert.equal(layout.columns,columns);
  assert.ok(layout.branded,'marketplace marks and colors match each destination');
  assert.ok(layout.noOverflow,'purchase labels fit inside their controls');
  assert.ok(layout.equal,'purchase controls have consistent dimensions and touch targets');
  assert.ok(layout.aligned,'purchase controls are aligned by row');
 };
 for(const width of [320,360,390,430]){
  await page.setViewportSize({width,height:900});
  await page.locator('.card-photo-link').first().click();
  await quick.locator('.detail-media .product-photo').waitFor();
  await quick.evaluate(d=>Promise.all(d.getAnimations().map(a=>a.finished.catch(()=>{}))));
  await verifyMarketplaceButtons(quick,2);
  await page.screenshot({path:'browser-evidence/marketplace-mobile-'+width+'.png'});
  await quick.getByRole('button',{name:'Tutup',exact:true}).click();
 }
 for(const [width,height] of [[621,900],[768,1024],[820,1180],[1024,768],[1180,820],[1024,600],[1440,900],[1920,1080]]){
  await page.setViewportSize({width,height});
  await page.locator('.card-photo-link').first().click();
  await quick.locator('.detail-media .product-photo').waitFor();
  await page.waitForFunction(()=>{
   const d=document.querySelector('.product-dialog[open]'),media=d?.querySelector('.detail-media'),copy=d?.querySelector('.detail-copy');
   return d&&media&&copy&&media.getBoundingClientRect().right<=copy.getBoundingClientRect().left&&d.getAnimations().every(a=>a.playState!=='running');
  });
  const geometry=await quick.evaluate(d=>{
   const box=d.getBoundingClientRect(),media=d.querySelector('.detail-media').getBoundingClientRect(),photo=d.querySelector('.detail-media .product-photo'),img=photo.getBoundingClientRect(),copy=d.querySelector('.detail-copy').getBoundingClientRect(),rail=d.querySelector('.media-sequence').getBoundingClientRect(),info=d.querySelector('.detail-information'),title=d.querySelector('.detail-summary h2').getBoundingClientRect(),price=d.querySelector('.detail-price-row').getBoundingClientRect(),buttons=[...d.querySelectorAll('.detail-purchase button')].map(b=>b.getBoundingClientRect());
   const inside=r=>r.left>=box.left-1&&r.right<=box.right+1&&r.top>=box.top-1&&r.bottom<=box.bottom+1;
   return {noOuterScroll:d.scrollHeight<=d.clientHeight+1&&d.scrollWidth<=d.clientWidth+1,fullMedia:inside(media)&&inside(img)&&Math.abs(img.height-media.height)<=2&&getComputedStyle(photo).objectFit==='contain',sideBySide:media.right<=copy.left,horizontalRail:rail.top>=media.bottom-1&&getComputedStyle(d.querySelector('.media-sequence')).flexDirection==='row',summary:inside(title)&&inside(price),actions:buttons.length===4&&buttons.every(inside),infoScroll:getComputedStyle(info).overflowY==='auto',oneRow:buttons.every(r=>Math.abs(r.top-buttons[0].top)<=1)};
  });
  assert.equal(geometry.noOuterScroll,true,'tablet/desktop dialog does not scroll at '+width);
  assert.equal(geometry.fullMedia,true,'full photo visible at '+width);
  assert.equal(geometry.sideBySide,true);assert.equal(geometry.horizontalRail,true);assert.equal(geometry.summary,true);assert.equal(geometry.actions,true);assert.equal(geometry.infoScroll,true);
  if(width>=1280)assert.equal(geometry.oneRow,true,'marketplaces are aligned on wide desktop');
  await verifyMarketplaceButtons(quick,width>=1280?4:2);
  await page.screenshot({path:'browser-evidence/quick-view-'+width+'x'+height+'.png'});
  await quick.getByRole('button',{name:'Tutup',exact:true}).click();
 }
 await page.setViewportSize({width:390,height:900});
 // Legacy visit history is removed; product views do not recreate it.
 await page.evaluate(()=>localStorage.setItem('ootd-discovery-v1',JSON.stringify({enabled:true,recent:[{id:'legacy',at:Date.now()}]})));
 await page.locator('.card-photo-link').first().click();
 await quick.locator('.detail-media .product-photo').waitFor();
 await page.waitForFunction(()=>localStorage.getItem('ootd-discovery-v1')===null);
 await quick.getByRole('button',{name:'Tutup',exact:true}).click();
 const filter=page.locator('.catalog-filter');
 await filter.locator('summary').click();
 assert.equal(await filter.getByRole('button',{name:'Terakhir dilihat',exact:true}).count(),0);
 assert.equal(await filter.getByRole('button',{name:'Hapus riwayat dilihat',exact:true}).count(),0);
 assert.equal(await filter.getByRole('option',{name:'Untukmu'}).count(),1);
 await filter.getByRole('button',{name:'Tutup filter',exact:true}).click();
 // Public release exercises the entire discovery suite without preview parameters.
 await page.goto(origin+'/');
 await page.getByRole('heading',{name:'Baju Uji',exact:true}).waitFor();
 const shortcuts=page.locator('.catalog-discovery-links');
 await shortcuts.waitFor();
 for(const [width,height] of [[320,844],[360,844],[390,844],[430,844],[820,1100],[1440,900]]){
  await page.setViewportSize({width,height});
  const controls=await shortcuts.evaluate(el=>{
   const h=el.querySelector('h2').getBoundingClientRect(),b=el.querySelector('.discovery-primary'),r=b.getBoundingClientRect(),s=getComputedStyle(b);
   return {sameRow:Math.abs((h.top+h.bottom-r.top-r.bottom)/2)<2,within:el.scrollWidth<=el.clientWidth+1,clean:s.textDecorationLine==='none'&&s.borderTopWidth==='0px'&&s.borderRadius!=='0px',height:r.height,secondary:[...el.querySelectorAll('.discovery-secondary')].every(x=>getComputedStyle(x).display==='none')};
  });
  assert.ok(controls.sameRow&&controls.within&&controls.clean&&controls.height>=44,'polished single-row discovery at '+width);
  assert.equal(controls.secondary,width<=620);
  await page.screenshot({path:'browser-evidence/discovery-shortcuts-'+width+'.png'});
 }
 await page.setViewportSize({width:390,height:844});
 await shortcuts.getByRole('button',{name:'Find My Match',exact:true}).click();
 await page.getByRole('region',{name:'Find My Match',exact:true}).waitFor();
 await page.getByRole('dialog',{name:'Eksplorasi OOTD'}).getByRole('button',{name:'Tutup eksplorasi'}).click();
 await page.locator('.catalog-filter summary').click();
 await page.getByRole('button',{name:'OOTD Stylist',exact:true}).click();
 const stylist=page.getByRole('dialog',{name:'Eksplorasi OOTD'});
 await stylist.getByRole('heading',{name:"Today's Edit",exact:true}).waitFor();
 await stylist.getByRole('progressbar',{name:'Langkah Stylist'}).waitFor();
 const captureSurface=async(label,scope)=>{for(const theme of ['light','dark']){await page.evaluate(theme=>{document.documentElement.dataset.theme=theme;},theme);for(const [width,height] of [[390,844],[820,1100],[1440,900]]){await page.setViewportSize({width,height});assert.ok(await scope.evaluate(el=>el.scrollWidth<=el.clientWidth+1),label+' fits '+width+' '+theme);await page.screenshot({path:'browser-evidence/final-'+label+'-'+theme+'-'+width+'.png'});}}await page.evaluate(()=>{document.documentElement.dataset.theme='light';});await page.setViewportSize({width:390,height:844});};
 await captureSurface('stylist',stylist);
 await stylist.getByRole('button',{name:'Lewati',exact:true}).click();
 await stylist.getByRole('heading',{name:'Gaya favoritmu?'}).waitFor();
 await stylist.getByRole('button',{name:'Lewati',exact:true}).click();
 await stylist.getByLabel('Anggaran maksimal (Rp)').fill('100000');
 await stylist.getByRole('button',{name:'Temukan pilihan',exact:true}).click();
 const result=stylist.getByRole('region',{name:'Hasil Stylist'});
 await result.getByRole('link',{name:'Baju Uji',exact:true}).waitFor();
 assert.equal(await result.getByRole('link',{name:'Celana Uji',exact:true}).count(),0);
 await stylist.getByRole('button',{name:'Simpan preferensi',exact:true}).click();
 assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('ootd-stylist-preferences-v1')).budget),'100000');
 await stylist.getByRole('button',{name:'Reset preferensi',exact:true}).click();
 assert.equal(await page.evaluate(()=>localStorage.getItem('ootd-stylist-preferences-v1')),null);
 await stylist.getByRole('button',{name:'Outfit',exact:true}).click();
 await stylist.getByRole('button',{name:'Mix & Match',exact:true}).waitFor();
 await stylist.getByText('Anggaran, segmen dan acara',{exact:true}).click();
 await stylist.getByLabel('Anggaran set (Rp)',{exact:true}).fill('100000');
 await stylist.getByRole('button',{name:'Acak ulang',exact:true}).click();
 // Playwright's inner "has" locator is evaluated relative to each slot, not the dialog.
 const core=stylist.locator('.outfit-slot').filter({has:page.getByRole('heading',{name:'Pakaian inti',exact:true})});
 await core.getByRole('heading',{name:'Pakaian inti',exact:true}).waitFor();
 await core.getByRole('link',{name:'Baju Uji',exact:true}).waitFor();
 await captureSurface('outfit',stylist);
 await core.getByRole('button',{name:'Kunci Pakaian inti',exact:true}).click();
 await stylist.getByRole('button',{name:'Acak ulang',exact:true}).click();
 await core.getByRole('link',{name:'Baju Uji',exact:true}).waitFor();
 const downloadPromise=page.waitForEvent('download');
 await stylist.getByRole('button',{name:'Simpan kolase',exact:true}).click();
 const collage=await downloadPromise;
 assert.equal(collage.suggestedFilename(),'ootd-outfit.png');
 const png=fs.readFileSync(await collage.path());
 assert.equal(png.readUInt32BE(16),1080);assert.equal(png.readUInt32BE(20),1350);
 await stylist.getByLabel('Nama set',{exact:true}).fill('Set Uji P2');
 await stylist.getByRole('button',{name:'Simpan set',exact:true}).click();
 assert.ok(await page.evaluate(()=>JSON.parse(localStorage.getItem('ootd-collections-v1')||'[]').some(c=>c.name==='Set Uji P2')));
 await stylist.getByRole('button',{name:'Wardrobe',exact:true}).click();
 await stylist.getByRole('button',{name:'Set Uji P2',exact:true}).click();
 await stylist.getByRole('button',{name:'Hapus koleksi',exact:true}).click();
 await stylist.getByRole('button',{name:'Style Swipe',exact:true}).click();
 await stylist.getByRole('button',{name:'Suka',exact:true}).click();
 assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('ootd-style-swipe-v1')).liked.length),1);
 await stylist.getByRole('button',{name:'Reset swipe',exact:true}).click();
 assert.equal(await page.evaluate(()=>localStorage.getItem('ootd-style-swipe-v1')),null);
 await stylist.getByRole('button',{name:'Wardrobe',exact:true}).click();
 await stylist.getByRole('button',{name:'Tandai dimiliki Baju Uji',exact:true}).click();
 const owned=stylist.getByRole('region',{name:'Pakaian dimiliki'});
 await owned.getByRole('link',{name:'Baju Uji',exact:true}).waitFor();
 await owned.getByRole('button',{name:'Hapus kepemilikan Baju Uji',exact:true}).click();
 await owned.getByRole('link',{name:'Baju Uji',exact:true}).waitFor({state:'hidden'});
 await stylist.getByRole('button',{name:'Find My Match',exact:true}).click();
 const reference=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=48;c.height=48;const x=c.getContext('2d');x.fillStyle='#0000FF';x.fillRect(0,0,48,48);return c.toDataURL('image/png').split(',')[1];});
 await stylist.getByLabel('Foto referensi',{exact:true}).setInputFiles({name:'blue.png',mimeType:'image/png',buffer:Buffer.from(reference,'base64')});
 await stylist.getByRole('button',{name:'Biru',exact:true}).click();
 assert.equal(await stylist.getByRole('button',{name:'Biru',exact:true}).getAttribute('aria-pressed'),'true');
 await stylist.getByRole('img',{name:'Pratinjau foto referensi'}).waitFor();
 const colorResults=stylist.getByRole('region',{name:'Hasil pencocokan warna'});
 await colorResults.getByRole('link',{name:'Baju Uji',exact:true}).waitFor();
 await captureSurface('find-my-match',stylist);
 assert.equal(await colorResults.getByRole('link',{name:'Celana Uji',exact:true}).count(),0);
 await stylist.getByText('Kategori, ukuran dan anggaran',{exact:true}).click();
 assert.equal(await stylist.getByLabel('Ukuran pencocokan',{exact:true}).inputValue(),'');
 await stylist.getByLabel('Anggaran pencocokan',{exact:true}).fill('90000');
 await colorResults.getByText('Belum ada produk sesuai warna dan filter ini.').waitFor();
 await stylist.getByRole('button',{name:'Hapus referensi',exact:true}).click();
 for(const [width,height] of [[320,800],[390,900],[768,1024],[1440,900]]){
  await page.setViewportSize({width,height});
  assert.ok(await stylist.evaluate(d=>d.scrollWidth<=d.clientWidth+1),'discovery dialog fits viewport '+width);
  await page.screenshot({path:'browser-evidence/discovery-release-'+width+'.png'});
 }
 await page.setViewportSize({width:390,height:900});
 await stylist.getByRole('button',{name:'Tutup eksplorasi'}).click();
 await page.locator('.catalog-filter').getByRole('button',{name:'Tutup filter',exact:true}).click();
 // The default newest-first order puts Celana Uji ahead of Baju Uji.
 // Open the intended starting product, not whichever card happens to be first.
 await page.locator('.product-grid article').filter({has:page.getByRole('heading',{name:'Baju Uji',exact:true})}).locator('.card-photo-link').click();
 await quick.getByRole('heading',{name:'Baju Uji',exact:true}).waitFor();
 await quick.getByRole('button',{name:'Bandingkan',exact:true}).click();
 await stylist.getByRole('button',{name:'Hapus Baju Uji',exact:true}).waitFor();
 await stylist.getByRole('button',{name:'Semua',exact:true}).click();
 const option=stylist.getByRole('button',{name:'Bandingkan Celana Uji',exact:true});
 await option.locator('.picker-image').waitFor();
 await option.click();
 assert.equal(await option.getAttribute('aria-pressed'),'true');
 await stylist.getByRole('searchbox',{name:'Cari produk untuk Bandingkan'}).waitFor();
 await captureSurface('compare-picker',stylist);
 assert.equal(await stylist.locator('.compare-tray').evaluate(el=>getComputedStyle(el).bottom),'0px');
 await stylist.getByRole('button',{name:'Lihat perbandingan (2)',exact:true}).click();
 const deck=stylist.locator('.compare-deck');
 await deck.waitFor();
 await captureSurface('compare-result',stylist);
 for(const product of ['Baju Uji','Celana Uji'])await deck.getByRole('link',{name:product,exact:true}).waitFor();
 for(const width of [320,360,375,390,414,430,768,820,1024,1280,1440,1920]){
  await page.setViewportSize({width,height:width===820?1100:width>=1024?900:844});
  assert.ok(await deck.evaluate(el=>el.scrollWidth<=el.clientWidth+1),'comparison fits two products at '+width);
  if(width>=1024)assert.equal(await stylist.locator('.compare-summary').isVisible(),true);
  await page.screenshot({path:'browser-evidence/comparison-'+width+'.png'});
 }
 await stylist.getByRole('button',{name:'Tutup eksplorasi'}).click();
 assert.equal(await quick.isVisible(),true,'comparison preserves product modal');
 await quick.getByRole('button',{name:'Tutup',exact:true}).click();
 recommendationsOff=true;
 await page.evaluate(()=>localStorage.removeItem('ootd-public-catalog-v3'));
 await page.goto(origin+'/?urut=untukmu');
 await page.waitForFunction(()=>JSON.parse(localStorage.getItem('ootd-public-catalog-v3')||'{}').quickFilters?.includes('disable_personal_recommendations'));
 await page.locator('.catalog-filter summary').click();
 assert.equal(await page.locator('.catalog-filter').getByRole('option',{name:'Untukmu'}).count(),0);
 assert.equal(await page.locator('.catalog-filter').getByRole('button',{name:'OOTD Stylist',exact:true}).count(),0,'existing recommendation switch disables discovery');
 assert.equal(await page.getByRole('combobox',{name:'Urutkan produk'}).inputValue(),'baru');
 await page.locator('.catalog-filter').getByRole('button',{name:'Tutup filter',exact:true}).click();
 assert.equal(await page.getByText('OOTD dapat menerima komisi dari pembelian melalui tautan afiliasi',{exact:false}).count(),0);
 await page.getByRole('contentinfo').getByRole('link',{name:'Tentang Kami'}).click();
 await page.getByRole('heading',{name:'Tentang Kami',exact:true}).waitFor();
  await page.locator('article.prose').getByText('OOTD — Wear Your Values.',{exact:true}).waitFor();
 await page.getByText('OOTD dapat menerima komisi dari pembelian melalui tautan afiliasi',{exact:false}).waitFor();
 await page.goto(origin+'/?outfit=set-uji');
 await page.getByRole('heading',{name:'Set Uji',exact:true}).waitFor();
 await page.getByRole('button',{name:'Lihat pilihan pembelian'}).click();
 const lookPurchase=page.getByRole('dialog',{name:'Beli item dalam set'});
 for(const marketplace of ['Shopee','Tokopedia','TikTok Shop','Lazada'])await lookPurchase.getByRole('button',{name:marketplace,exact:true}).waitFor();
 assert.equal(await lookPurchase.locator('.look-purchase-item').count(),1);
 await lookPurchase.getByRole('button',{name:'Tutup',exact:true}).click();
 await page.getByRole('button',{name:'Baju Uji',exact:true}).click();
 await page.getByRole('link',{name:'Baju Uji · Lihat produk'}).click();
 await page.getByRole('heading',{name:'Baju Uji',exact:true}).waitFor();
 const detailImage=page.locator('.product-details .detail-media .product-photo').first();await detailImage.waitFor();assert.equal(await detailImage.evaluate(el=>getComputedStyle(el).objectFit),'contain');assert.match(await detailImage.getAttribute('src'),/-1080\.webp/,'detail requests the full derivative only after opening');
 const related=page.locator('.related-products');await related.getByRole('heading',{name:'Produk terkait',exact:true}).waitFor();
 assert.equal(await related.getByRole('link',{name:'Tambahan 0 · Rp120.000',exact:true}).getAttribute('href'),'/?produk=extra-0');
 assert.equal(await related.getByRole('link',{name:/Celana Uji/}).count(),0);
 assert.equal(await related.getByRole('link',{name:/Baju Uji/}).count(),0);
 assert.equal(await related.getByRole('link').count(),6);assert.equal(relatedRequests,1);
 await verifyMarketplaceButtons(page.locator('.product-details'),2);
 await page.getByRole('button',{name:'Beli di Shopee'}).click();
 await page.waitForURL('https://shopee.co.id/item-uji');
 assert.equal(buyRequests,1);assert.equal(unexpectedVisits,0);assert.deepEqual(errors,[]);
 console.log('PASS connected catalog fixture: data, signed photo, favorites, outfit hotspot, detail, affiliate navigation and no tracking');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
