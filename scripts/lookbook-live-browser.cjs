const {chromium}=require('/tmp/ootd-browser/node_modules/playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const site='https://ootd.web.id';
const isThumb=url=>{try{const u=new URL(url);return u.origin===site&&/^\/thumb\/[a-f0-9-]{36}$/i.test(u.pathname);}catch{return false;}};
const isFull=url=>new URL(url).searchParams.get('size')==='full';
(async()=>{
 const browser=await chromium.launch();
 try{
 for(const profile of [{name:'mobile',viewport:{width:390,height:844},deviceScaleFactor:3,isMobile:true,hasTouch:true},{name:'desktop',viewport:{width:1440,height:900},deviceScaleFactor:1}]){
  const {name,...options}=profile,context=await browser.newContext(options),page=await context.newPage();
  const received=[],pending=[];page.on('response',response=>{if(!isThumb(response.url())||response.status()!==200)return;pending.push((async()=>{try{const bytes=(await response.body()).length;received.push({url:response.url(),bytes,full:isFull(response.url())});}catch{}})());});
  await page.goto(site+'/',{waitUntil:'domcontentloaded',timeout:45000});
  const cards=page.locator('.product-grid .card-photo-link img');await cards.first().waitFor({timeout:25000});
  await page.waitForFunction(()=>Array.from(document.querySelectorAll('.product-grid .card-photo-link img')).some(i=>i.complete&&i.naturalWidth>0),{},{timeout:25000});
  const card=cards.first();await card.scrollIntoViewIfNeeded();await card.evaluate(i=>i.decode());
  const cardInfo=await card.evaluate(i=>({url:i.currentSrc,width:i.naturalWidth,displayWidth:i.getBoundingClientRect().width}));
  assert.ok(isThumb(cardInfo.url)&&!isFull(cardInfo.url),'catalog card must select 360px URL');
  assert.equal(cardInfo.width,360,'catalog card must decode the 360px rendition');
  await page.waitForTimeout(700);await Promise.allSettled(pending);
  const initial=received.slice();assert.ok(initial.length>0,'no actual catalog media response');
  assert.ok(initial.every(r=>!r.full),'catalog loaded full-resolution photo before opening');
  await page.screenshot({path:'browser-evidence/lookbook-live-'+name+'-catalog.png'});
  const catalogTiming=await page.evaluate(()=>performance.getEntriesByType('resource').filter(e=>new URL(e.name).pathname.startsWith('/thumb/')).map(e=>({url:e.name,transferSize:e.transferSize,encodedBodySize:e.encodedBodySize})));
  // Navigate directly to the matching product, without hover switching to a second card photo.
  const href=await card.locator('xpath=ancestor::a').getAttribute('href');
  assert.ok(href,'product link missing');
  await page.goto(new URL(href,site).href,{waitUntil:'domcontentloaded',timeout:45000});
  const detail=page.locator('.detail-gallery .catalog-image-frame img, .product-details .detail-media .catalog-image-frame img').first();
  await detail.waitFor({timeout:25000});await detail.evaluate(i=>i.decode());
  const detailInfo=await detail.evaluate(i=>({url:i.currentSrc,width:i.naturalWidth}));
  assert.ok(isThumb(detailInfo.url)&&isFull(detailInfo.url),'detail must use full derivative');
  assert.equal(detailInfo.width,1080);
  assert.equal(new URL(detailInfo.url).pathname,new URL(cardInfo.url).pathname,'compare same photo');
  await page.waitForTimeout(500);await Promise.allSettled(pending);
  const full=received.find(r=>r.url===detailInfo.url&&r.full);assert.ok(full,'no actual detail response');
  const small=initial.find(r=>r.url===cardInfo.url);assert.ok(small,'no actual card response');
  const detailTiming=await page.evaluate(()=>performance.getEntriesByType('resource').filter(e=>new URL(e.name).pathname.startsWith('/thumb/')).map(e=>({url:e.name,transferSize:e.transferSize,encodedBodySize:e.encodedBodySize})));
  await page.screenshot({path:'browser-evidence/lookbook-live-'+name+'-detail.png'});
  console.log('LOOKBOOK_LIVE '+JSON.stringify({profile:name,card:cardInfo,cardBodyBytes:small.bytes,detail:detailInfo,detailBodyBytes:full.bytes,initialImageResponses:initial.length,initialTotalBodyBytes:initial.reduce((n,r)=>n+r.bytes,0),initialFullRequests:initial.filter(r=>r.full).length,cardTiming:catalogTiming.find(r=>r.url===cardInfo.url)??null,detailTiming:detailTiming.find(r=>r.url===detailInfo.url)??null}));
  await context.close();
 }
 }finally{await browser.close();}
})().catch(error=>{console.error('LOOKBOOK_LIVE_FAILED',error.message);process.exitCode=1;});
