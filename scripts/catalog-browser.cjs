const assert=require('node:assert/strict');
const {createRequire}=require('node:module');
const load=createRequire('/tmp/ootd-browser/package.json');
const {chromium}=load('playwright');
const {buildSync}=require('esbuild');
const makeFixture=(count=26)=>buildSync({stdin:{contents:`
  import React from 'react';
  import {createRoot} from 'react-dom/client';
  import {Catalog,SavedNav} from './components/shopping';
  const products=Array.from({length:${count}},(_,i)=>({id:'item-'+i,slug:'item-'+i,name:'Item '+i,price:50000+i,category_id:'c',marketplace:'shopee',note:'',sizes:[],colors:[],status:'active',price_checked_at:null,created_at:'2026-01-01',popularity:26-i,product_images:i===0?Array.from({length:8},(_,j)=>({id:'photo-'+j,alt:'Foto '+j,position:j})):[],video_path:i===0?'test.mp4':null}));
  createRoot(document.getElementById('root')).render(<><header><SavedNav/></header><Catalog home products={products} categories={[{id:'c',slug:'atasan',name:'Atasan'}]} looks={[{id:"look",slug:"look",title:"Look",description:"",cover_url:null,outfit_set_items:[{product_id:"item-0",position:0,hotspot_x:null,hotspot_y:null},{product_id:"item-1",position:1,hotspot_x:null,hotspot_y:null}]}]} failed={false}/></>);
  `,resolveDir:process.cwd(),loader:'tsx'},jsx:'automatic',bundle:true,write:false,define:{'process.env.NODE_ENV':'"production"','process.env.NEXT_PUBLIC_OOTD_CLOUDFLARE':'"0"','process.env.NEXT_PUBLIC_OOTD_EDGE_URL':'""','process.env.NEXT_PUBLIC_SUPABASE_URL':'""','process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY':'""'}}).outputFiles[0].text;
const fixture=makeFixture();
(async()=>{
 const browser=await chromium.launch();
 try{
  const sizesFixture=buildSync({stdin:{contents:`import {catalogImageSizes} from './lib/catalog-image-sizes'; document.querySelector('img').sizes=catalogImageSizes();`,resolveDir:process.cwd(),loader:'ts'},bundle:true,write:false}).outputFiles[0].text;
  const highDpr=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:3});
  try{
   await highDpr.route('http://localhost:3100/**',route=>{const pathname=new URL(route.request().url()).pathname;if(pathname==='/image-policy')return route.fulfill({contentType:'text/html',body:'<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"></head><body><img style="width:176px;height:176px" alt="Test"></body></html>'});const n=pathname.includes('1080')?1080:360;return route.fulfill({contentType:'image/svg+xml',body:`<svg xmlns="http://www.w3.org/2000/svg" width="${n}" height="${n}"><rect width="${n}" height="${n}" fill="gray"/></svg>`});});
   await highDpr.goto('http://localhost:3100/image-policy');await highDpr.addScriptTag({content:sizesFixture});
   await highDpr.locator('img').evaluate(img=>{img.srcset='/photo-360.svg 360w, /photo-1080.svg 1080w';img.src='/photo-360.svg';});
   await highDpr.waitForFunction(()=>{const img=document.querySelector('img');return img.complete&&img.naturalWidth>0;});
   assert.ok((await highDpr.locator('img').evaluate(img=>img.currentSrc)).endsWith('/photo-1080.svg'),'390px DPR3 two-column cards need the 1080px rendition to avoid undersampling');
  }finally{await highDpr.close();}
  for(const width of [320,360,390,540,768,1024,1180,1280,1440,1536,1920]){
   const page=await browser.newPage({viewport:{width,height:900}});
   await page.route(/http:\/\/localhost:3100\/test-catalog(?:\?.*)?$/,route=>route.fulfill({contentType:'text/html',body:'<!doctype html><html lang="id"><title>Uji etalase</title><main id="root"></main></html>'}));
   await page.goto('http://localhost:3100/test-catalog?src=ig');
   for(const name of ['tokens','base','storefront'])await page.addStyleTag({path:'app/styles/'+name+'.css'});
   await page.addStyleTag({path:'static/preview.css'});
   const errors=[];page.on('pageerror',e=>{errors.push(e.message);console.error('Catalog fixture page error:',e.message);});
   await page.addScriptTag({content:fixture});
   await page.locator('.product-grid article').nth(11).waitFor();assert.deepEqual(errors,[]);
   assert.equal(await page.getByRole('button',{name:'Muat lagi',exact:true}).count(),0,'normal browsers must not need a manual load-more button');
   await page.evaluate(()=>document.querySelector('[data-catalog-sentinel]')?.scrollIntoView({block:'end'}));
   await page.waitForFunction(()=>document.querySelectorAll('.product-grid article').length===26);
   assert.equal(await page.locator('[data-catalog-sentinel]').count(),0,'infinite scroll stops at the final batch');
   assert.equal(await page.locator('.catalog-loading-dots').count(),0,'loader disappears after all products are displayed');
   const productLinks=await page.locator('.product-grid .catalog-product-name a').evaluateAll(links=>links.map(link=>link.getAttribute('href')));
   assert.equal(new Set(productLinks).size,26,'automatic loading never duplicates cards');
   assert.equal(await page.locator('.product-grid article.catalog-appended').count(),14,'only subsequent cards use the reveal animation');
   const cardPlay=page.getByRole('button',{name:'Putar video Item 0',exact:true});
   assert.ok(await cardPlay.isVisible(),'play icon is available on every viewport');
   assert.equal(await cardPlay.innerText(),'','play is icon-only');
   const beforePlay=page.url();
   await cardPlay.click();
   const popup=page.locator('.catalog-video-dialog[open]');
   await popup.waitFor();
   await page.waitForTimeout(360);
   assert.equal(await page.getByRole('dialog').count(),1,'only video dialog opens');
   assert.equal(await page.locator('.product-dialog[open]').count(),0);
   assert.equal(page.url(),beforePlay,'video never navigates');
   assert.ok(await popup.evaluate(el=>{const r=el.getBoundingClientRect();return r.width<innerWidth*.9&&r.height<innerHeight*.8&&Math.abs(r.left+r.width/2-innerWidth/2)<3&&Math.abs(r.top+r.height/2-innerHeight/2)<3;}),'non-fullscreen centered popup fits viewport');
   assert.ok(await popup.evaluate(el=>getComputedStyle(el,'::backdrop').backdropFilter.includes('blur')),'backdrop blurs catalog');
   assert.equal(await page.locator('.product-grid article').count(),26,'grid stays mounted');
   await page.getByRole('button',{name:'Tutup video Item 0',exact:true}).click();
   await popup.waitFor({state:'hidden'});
   assert.equal(await cardPlay.evaluate(el=>document.activeElement===el),true,'focus returns to play button');
   await cardPlay.click();await popup.waitFor();await page.mouse.click(4,4);await popup.waitFor({state:'hidden'});
   await cardPlay.click();await popup.waitFor();await page.keyboard.press('Escape');await popup.waitFor({state:'hidden'});
   await page.locator('.card-media a').first().click();
   await page.getByRole('dialog').getByRole('button',{name:/^(Beli|Lihat) di Shopee$/}).waitFor();
   assert.ok(await page.locator('.product-dialog').evaluate(el=>el.scrollWidth<=el.clientWidth+1),'dialog must fit viewport');
   assert.ok(await page.locator('.media-sequence').evaluate(el=>el.getBoundingClientRect().right<=innerWidth),'gallery must stay within screen');
   const gallery=page.locator('.media-sequence');
   const videoTile=gallery.getByRole('button',{name:'Lihat video 1',exact:true});
   assert.equal(await videoTile.count(),1,'video uses an accessible thumbnail');
   assert.equal(await videoTile.innerText(),'','video has no numbered text label');
   assert.equal(await gallery.getByText(/Jeda foto|Lanjutkan foto/).count(),0,'slideshow controls removed');
   // Compare layout dimensions independently of the dialog's opening transform.
   const tileSize=el=>[el.offsetWidth,el.offsetHeight];
   assert.deepEqual(await videoTile.evaluate(tileSize),await gallery.getByRole('button',{name:'Lihat foto 1',exact:true}).evaluate(tileSize),'video and photo tiles have equal size');
   if(width===390){
    await page.waitForTimeout(4800);
    assert.equal(await gallery.getByRole('button',{name:'Lihat foto 1',exact:true}).getAttribute('aria-pressed'),'true','gallery remains on selected photo without automatic advance');
    await videoTile.click();assert.equal(await videoTile.getAttribute('aria-pressed'),'true');
    await gallery.getByRole('button',{name:'Lihat foto 2',exact:true}).click();
    assert.equal(await gallery.getByRole('button',{name:'Lihat foto 2',exact:true}).getAttribute('aria-pressed'),'true','manual navigation remains available');
   }
   if(width>620){assert.ok(await page.locator('.catalog.wrap').evaluate(el=>el.getBoundingClientRect().width>=innerWidth-2),'desktop catalog must span viewport');}
   const columns=await page.locator('.product-grid').evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length);assert.equal(columns,width>=1536?6:width>=1200?5:width>=900?4:width>620?3:2,'responsive editorial grid');
   if(width<=620){
    assert.equal(await page.locator('.card-video').first().count(),1);
    assert.ok(await page.locator('.media-sequence').evaluate(el=>el.scrollWidth>el.clientWidth),'thumbnail row scrolls independently');
   }
   await page.keyboard.press('Escape');
   const toggle=page.locator('.catalog-grid-toggle');
   const assertSquare=async()=>{const geometry=await page.locator('.product-grid .card-media .catalog-image-frame').first().evaluate(el=>{const box=el.getBoundingClientRect(),photo=el.firstElementChild,r=photo.getBoundingClientRect();return {square:Math.abs(box.width-box.height)<=1,fills:Math.abs(r.width-box.width)<=1&&Math.abs(r.height-box.height)<=1,fit:getComputedStyle(photo).objectFit};});assert.deepEqual(geometry,{square:true,fills:true,fit:'cover'});};await assertSquare();
   const titleSize=()=>page.locator('.product-grid .catalog-product-name').first().evaluate(el=>getComputedStyle(el).fontSize);
   assert.equal(await titleSize(),columns===4?'12px':'14px','phone title is reduced from the former effective 16px; normal tablet and desktop remain 14px');
   assert.equal(await page.locator('.product-grid .catalog-product-name a').first().evaluate(el=>getComputedStyle(el).fontSize),columns===4?'12px':'14px','visible product link inherits title size');
    assert.ok(await page.locator('.product-grid .catalog-product-name a').first().evaluate(el=>el.getBoundingClientRect().height>=36),'product title has a generous touch area');
    assert.equal(await page.getByRole('heading',{name:'Daftar produk',level:2}).count(),1);
    if(width<=620){for(const selector of ['.catalog-filter summary','.fashion-categories .chip'])assert.ok(await page.locator(selector).first().evaluate(el=>el.getBoundingClientRect().height>=44),'mobile filter target must be at least 44px');}
   const countColumns=()=>page.locator('.product-grid').evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length);
   if(width>620&&width<1200){
    assert.ok(await toggle.isVisible());
    for(const n of (columns===4?[2,3,4,2,3]:[4,2,3])){await toggle.click();assert.equal(await countColumns(),n);assert.equal(await titleSize(),n===4?'12px':'14px','tablet density typography unchanged');await assertSquare();assert.equal(await page.locator('article').count(),26);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));}
    assert.equal(await page.evaluate(()=>localStorage.getItem('ootd-tablet-columns-v1')),'3');
   }else{assert.equal(await toggle.isVisible(),false);if(width<=620){assert.equal(await countColumns(),2,'all phone widths keep two product columns');assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));assert.ok(await page.locator('.product-grid article').first().evaluate(el=>el.scrollWidth<=el.clientWidth+1),'compact phone card must not overflow');}}
   assert.equal(await page.locator('article').count(),26);
   await page.getByRole('button',{name:'Simpan Item 0',exact:true}).click();
   await page.getByRole('button',{name:'Tersimpan (1)'}).click();
   assert.equal(await page.locator('article').count(),1);
   await page.locator('.card-media a').first().click();await page.getByRole('dialog').waitFor();
   await page.getByRole('dialog').getByRole('heading',{name:'Produk terkait'}).waitFor();
   await page.getByRole('dialog').getByRole('link',{name:'Item 1 · Rp50.001'}).waitFor();
   await page.keyboard.press('Escape');assert.equal(await page.getByRole('dialog').count(),0);
   await page.getByRole('button',{name:'Tersimpan (1)',exact:true}).click();
   await page.getByRole('searchbox').fill('Item 25');await page.waitForFunction(()=>new URL(location.href).searchParams.get('q')==='Item 25');
   assert.equal(await page.locator('article').count(),1);
   await page.getByRole('heading',{name:'Item 25',exact:true}).getByRole('link').click();
   await page.getByRole('dialog').waitFor();
   await page.keyboard.press('Escape');
   await page.goto('http://localhost:3100/test-catalog?kategori=invalid&urut=invalid');
   for(const name of ['tokens','base','storefront'])await page.addStyleTag({path:'app/styles/'+name+'.css'});
   await page.addStyleTag({path:'static/preview.css'});
   await page.addScriptTag({content:fixture});
   await page.locator('.product-grid article').nth(11).waitFor();
   if(width>620&&width<1200)assert.equal(await countColumns(),3,'grid preference survives navigation');
   await page.getByText('Filter',{exact:false}).filter({hasText:/^Filter/}).first().click();
   const categories=page.getByRole('navigation',{name:'Filter kategori'});
   const allLink=categories.getByRole('link',{name:'Semua',exact:true});
   assert.equal(await allLink.getAttribute('aria-current'),'page');
   assert.equal(await allLink.getAttribute('href'),'/#etalase');
   assert.equal(await categories.getByRole('link',{name:'Atasan',exact:true}).getAttribute('href'),'/?kategori=atasan');
   assert.equal(await page.locator('.catalog-index').count(),0,'no duplicate directory below product cards');
   assert.equal(await page.getByLabel('Kategori',{exact:true}).count(),0,'category chips are the single category selector');
   await page.getByRole('button',{name:'Tutup filter',exact:true}).click();
   await page.locator('.card-media a').first().click();
   await page.getByRole('dialog').getByRole('button',{name:/^(Beli|Lihat) di Shopee$/}).waitFor();
   await page.keyboard.press('Escape');
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   await page.close();
  }
  // Verify more than one batch, a centered sentinel and the manual fallback for older browsers.
  for(const fallback of [false,true]){
   const page=await browser.newPage({viewport:{width:390,height:844},reducedMotion:'reduce'});
   try{
    if(fallback)await page.addInitScript(()=>{Object.defineProperty(window,'IntersectionObserver',{value:undefined,configurable:true});});
    await page.route('http://localhost:3100/infinite-catalog',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><html lang="id"><div id="root"></div></html>'}));
    await page.goto('http://localhost:3100/infinite-catalog');
    for(const name of ['tokens','base','storefront'])await page.addStyleTag({path:'app/styles/'+name+'.css'});
    await page.addScriptTag({content:makeFixture(62)});
    await page.locator('.product-grid article').nth(11).waitFor();
    assert.equal(await page.locator('.product-grid article').count(),12);
    for(const expected of [36,60,62]){
     if(fallback)await page.getByRole('button',{name:'Muat lagi',exact:true}).click();
     else{
      const marker=page.locator('[data-catalog-sentinel]');
      assert.ok(await marker.evaluate(el=>{const a=el.getBoundingClientRect(),b=document.querySelector('.product-grid').getBoundingClientRect();return Math.abs((a.left+a.right)-(b.left+b.right))<=2;}),'sentinel is centered under the whole grid');
      await marker.scrollIntoViewIfNeeded();
     }
     await page.waitForFunction(n=>document.querySelectorAll('.product-grid article').length===n,expected);
    }
    assert.equal(await page.locator('.catalog-load-more').count(),0);
    assert.equal(await page.locator('.product-grid article.catalog-appended').first().evaluate(el=>getComputedStyle(el).animationName),'none','reduced motion disables product reveal');
    await page.getByRole('searchbox').fill('Item 61');
    await page.waitForFunction(()=>document.querySelectorAll('.product-grid article').length===1);
    assert.equal(await page.locator('.catalog-product-name').innerText(),'Item 61');
   }finally{await page.close();}
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
