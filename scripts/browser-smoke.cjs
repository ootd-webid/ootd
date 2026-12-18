const assert = require('node:assert/strict');
const { createRequire } = require('node:module');
const fs = require('node:fs');
const load = createRequire('/tmp/ootd-browser/package.json');
const { chromium } = load('playwright');
const axe = load('axe-core');
const base = 'http://localhost:3100';
const path=require('node:path');
async function attachPreview(context){
 const root=path.resolve('out/static-preview');
 await context.route(base+'/**',async route=>{
  const name=new URL(route.request().url()).pathname;
  const file=path.resolve(root,'.'+(name==='/'?'/index.html':name));
  if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return route.fulfill({status:404});
  return route.fulfill({path:file,contentType:file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html; charset=utf-8'});
 });
}
(async()=>{
  const browser = await chromium.launch({headless:true});
  fs.mkdirSync('browser-evidence',{recursive:true});
  try {
    await Promise.all([360,768,1280].map(async width=>{
      const context = await browser.newContext({viewport:{width,height:900},reducedMotion:'reduce',colorScheme:'dark'});
      await attachPreview(context);
      const page = await context.newPage();
      const exceptions=[];
      page.on('pageerror',e=>exceptions.push(e.message));
      await page.goto(base,{waitUntil:'networkidle'});await page.getByText('Etalase sementara tidak tersedia',{exact:true}).waitFor();
      assert.equal(await page.locator('html').getAttribute('data-theme'),'light','default ignores system dark');
      await page.keyboard.press('Tab');
      assert.equal(await page.evaluate(()=>document.activeElement?.textContent),'Lewati ke konten utama');
      await page.keyboard.press('Enter');
      assert.equal(await page.evaluate(()=>location.hash),'#main-content');
      await page.evaluate(()=>window.scrollTo(0,0));
      const toggle=page.getByRole('button',{name:'Ganti tema'});
      await toggle.waitFor();
      for(const theme of ['light','dark']){
        if(theme==='dark'){await toggle.click();await page.waitForFunction(()=>document.documentElement.dataset.theme==='dark');}
        assert.equal(await toggle.getAttribute('aria-pressed'),String(theme==='dark'));
        const metrics=await page.evaluate(()=>({
          viewport:innerWidth, width:document.documentElement.scrollWidth,
          header:document.querySelector('.site-header').scrollWidth,
          navHeight:document.querySelector('.nav').getBoundingClientRect().height,
          catalogFirst:document.querySelector('#main-content')?.firstElementChild?.id==='etalase',
          touch:[...document.querySelectorAll('header a,header button')].filter(el=>el.getClientRects().length>0&&getComputedStyle(el).visibility==='visible').every(el=>el.getBoundingClientRect().height>=44),
        }));
        assert.ok(metrics.width<=metrics.viewport+1,JSON.stringify(metrics));
        assert.ok(metrics.header<=metrics.viewport+1,JSON.stringify(metrics));
        assert.ok(metrics.navHeight>0);
        assert.ok(metrics.catalogFirst);
        assert.ok(metrics.touch,JSON.stringify(metrics));
        await page.addScriptTag({content:axe.source});
        const violations=await page.evaluate(async()=> (await axe.run({runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa']}})).violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)})));
        assert.deepEqual(violations,[],JSON.stringify(violations));
        await page.screenshot({path:'browser-evidence/store-'+width+'-'+theme+'.png',fullPage:true});
      }
      assert.equal(await page.getByText('OOTD dapat menerima komisi dari pembelian melalui tautan afiliasi',{exact:false}).count(),0);
      assert.equal(await page.locator('#looks').count(),0);
      assert.equal(await page.locator('.site-header a').filter({hasText:/Outfit set|Tentang/i}).count(),0);
      await page.getByRole('contentinfo').getByRole('link',{name:'Syarat Penggunaan'}).click();
      await page.getByRole('heading',{name:'Syarat Penggunaan'}).waitFor();
      await page.getByRole('contentinfo').getByRole('link',{name:'Kontak'}).click();
      await page.getByRole('heading',{name:'Kontak',exact:true}).waitFor();
      await page.getByRole('button',{name:'Kirim pesan',exact:true}).waitFor();
      assert.equal(await page.locator('a[href^="mailto:"]').count(),0);
      assert.ok(!(await page.locator('body').innerText()).includes('ootd.web.id@gmail.com'));
      await page.getByRole('contentinfo').getByRole('link',{name:'Tentang Kami'}).click();
      await page.getByRole('heading',{name:'Tentang Kami',exact:true}).waitFor();
  await page.locator('article.prose').getByText('OOTD — Wear Your Values.',{exact:true}).waitFor();
      await page.getByText('OOTD dapat menerima komisi dari pembelian melalui tautan afiliasi',{exact:false}).waitFor();
      await page.reload({waitUntil:'networkidle'});
      assert.equal(await page.locator('html').getAttribute('data-theme'),'dark');
      assert.deepEqual(exceptions,[]);
      console.log('PASS',width,'px: both themes, keyboard, touch targets, axe AA, reduced motion and persistence');
      await context.close();
    }));
    const context=await browser.newContext();
    await context.addInitScript(()=>{Storage.prototype.getItem=function(){throw new Error('blocked')};Storage.prototype.setItem=function(){throw new Error('blocked')}});
    await attachPreview(context);
    const page=await context.newPage();await page.goto(base,{waitUntil:'networkidle'});
    await page.getByRole('button',{name:'Ganti tema'}).click();
    await page.waitForFunction(()=>document.documentElement.dataset.theme==='dark');
    console.log('PASS storage unavailable');
    await context.close();
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
