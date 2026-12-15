import assert from 'node:assert/strict';
import {sitemap,publicMetadata} from '../cloudflare/seo';
import config from '../config/public-project.json';
import {journalResponse} from '../cloudflare/journal';
import {purchaseDestination} from '../lib/purchase-navigation';
import {marketplaces,type Marketplace} from '../lib/affiliate-marketplace';
async function main(){
 const query=new URL(config.url+'/rest/v1/products');query.search=new URLSearchParams({select:'slug',status:'in.(active,soldout)',order:'slug.asc',limit:'1'}).toString();
 const r=await fetch(query.href,{headers:{apikey:config.publishableKey},signal:AbortSignal.timeout(10000)});assert.equal(r.status,200,'public catalog must be reachable');
 const rows=await r.json() as {slug:string}[];
 const edge=await fetch(config.url+'/functions/v1/ootd-public/seo/sitemap?offset=0',{headers:{apikey:config.publishableKey},signal:AbortSignal.timeout(15000)});assert.equal(edge.status,200,'SEO edge fallback must be reachable');assert.ok(Array.isArray(await edge.json()));
 const map=await sitemap();assert.equal(map.status,200,'sitemap must work against real public Supabase REST API');
 const xml=await map.text();assert.match(xml,/<urlset xmlns=/);assert.ok(xml.includes('https://ootd.web.id/?halaman=kontak'));
 if(rows[0]){const slug=rows[0].slug;assert.ok(xml.includes('https://ootd.web.id/?produk='+encodeURIComponent(slug)));const detail=await publicMetadata(new Response('<html><head><title>Preview</title></head></html>'),new URL('https://ootd.web.id/?produk='+encodeURIComponent(slug)),'GET');assert.equal(detail.status,200);assert.match(await detail.text(),/name="robots" content="index,follow"/);}
 const journalEdge=await fetch(config.url+'/functions/v1/ootd-public/journal/sitemap?offset=0',{headers:{apikey:config.publishableKey},signal:AbortSignal.timeout(15000)});assert.equal(journalEdge.status,200,'Journal edge fallback must be reachable');const articles=await journalEdge.json() as {slug:string}[];
 const journalMap=await journalResponse(new Request('https://ootd.web.id/journal/sitemap.xml'));assert.equal(journalMap.status,200);assert.match(await journalMap.text(),/<urlset/);
 const journalHome=await journalResponse(new Request('https://ootd.web.id/journal'));assert.equal(journalHome.status,200);
 if(articles[0]){const page=await journalResponse(new Request('https://ootd.web.id/journal/'+articles[0].slug));assert.equal(page.status,200);assert.match(await page.text(),/"@type":"Article"/);}
 // Read-only purchase resolution: never follow the external destination or record a click.
 const active=new URL(config.url+'/rest/v1/products');active.search=new URLSearchParams({select:'slug,marketplace',status:'eq.active',order:'slug.asc',limit:'1'}).toString();
 const activeResponse=await fetch(active.href,{headers:{apikey:config.publishableKey},redirect:'error',signal:AbortSignal.timeout(10000)});
 assert.equal(activeResponse.status,200,'active public products must be reachable');
 const activeRows=await activeResponse.json() as {slug:string;marketplace:string}[];
 if(activeRows[0]){
  const {slug,marketplace}=activeRows[0];
  assert.ok(marketplaces.includes(marketplace as Marketplace),'primary marketplace must be supported');
  await purchaseDestination(slug,marketplace,async path=>{
   const response=await fetch(config.url+'/functions/v1/ootd-public'+path,{headers:{apikey:config.publishableKey},redirect:'manual',signal:AbortSignal.timeout(5000)});
   if(response.status!==200){await response.body?.cancel().catch(()=>{});return {status:response.status};}
   const data=await response.json();return {status:response.status,url:data?.url};
  });
  console.log('PASS marketplace live: validated public destination without navigation or click recording');
 }else console.log('SKIP marketplace live: no active product');
 console.log('PASS SEO live: actual anonymous catalog, XML sitemap, product canonical metadata and Journal');
}
main().catch(e=>{console.error(e);process.exitCode=1;});
