import assert from 'node:assert/strict';
import {sitemap,publicMetadata} from '../cloudflare/seo';
import config from '../config/public-project.json';
async function main(){
 const query=new URL(config.url+'/rest/v1/products');query.search=new URLSearchParams({select:'slug',status:'in.(active,soldout)',order:'slug.asc',limit:'1'}).toString();
 const r=await fetch(query.href,{headers:{apikey:config.publishableKey},signal:AbortSignal.timeout(10000)});assert.equal(r.status,200,'public catalog must be reachable');
 const rows=await r.json() as {slug:string}[];
 const edge=await fetch(config.url+'/functions/v1/ootd-public/seo/sitemap?offset=0',{headers:{apikey:config.publishableKey},signal:AbortSignal.timeout(15000)});assert.equal(edge.status,200,'SEO edge fallback must be reachable');assert.ok(Array.isArray(await edge.json()));
 const map=await sitemap();assert.equal(map.status,200,'sitemap must work against real public Supabase REST API');
 const xml=await map.text();assert.match(xml,/<urlset xmlns=/);assert.ok(xml.includes('https://ootd.web.id/?halaman=kontak'));
 if(rows[0]){const slug=rows[0].slug;assert.ok(xml.includes('https://ootd.web.id/?produk='+encodeURIComponent(slug)));const detail=await publicMetadata(new Response('<html><head><title>Preview</title></head></html>'),new URL('https://ootd.web.id/?produk='+encodeURIComponent(slug)),'GET');assert.equal(detail.status,200);assert.match(await detail.text(),/name="robots" content="index,follow"/);}
 console.log('PASS SEO live: actual anonymous catalog, XML sitemap, product canonical metadata');
}
main().catch(e=>{console.error(e);process.exitCode=1;});
