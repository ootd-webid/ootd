import test from 'node:test';
import assert from 'node:assert/strict';
import {canonicalPage,validReport,trustedSeoWorkflow,site,type SeoReport} from '../supabase/functions/ootd-seo-monitor/policy';
import {sitemapUrls,inspectHtml,refreshSearchToken} from '../scripts/seo-monitor';
test('crawler accepts only canonical public URLs on OOTD',()=>{
 for(const u of [site+'/',site+'/?produk=gamis',site+'/?kategori=hijab',site+'/journal/panduan-hijab',site+'/?halaman=kontak'])assert.equal(canonicalPage(u),true,u);
 for(const u of ['http://ootd.web.id/','https://studio.ootd.web.id/',site+'/?kategori=tersimpan',site+'/?produk=gamis&src=wa',site+'/journal/',site+'/admin',site+'/#saved',site+'/?produk=../private'])assert.equal(canonicalPage(u),false,u);
 assert.deepEqual(sitemapUrls('<urlset><url><loc>'+site+'/?produk=gamis</loc><image:image><image:loc>'+site+'/thumb/test</image:loc></image:image></url><url><loc>'+site+'/?produk=gamis</loc></url></urlset>'),[site+'/?produk=gamis']);
 assert.throws(()=>sitemapUrls('<html/>'));
});
test('HTML checks distinguish canonical, noindex, missing schema and redirect',()=>{
 const url=site+'/?produk=gamis',head='<head><title>Gamis</title><meta name="description" content="Gamis untuk berbagai agenda dengan pilihan warna dan detail."><link href="'+url+'" rel="canonical"><meta content="index,follow" name="robots"></head>';
 assert.deepEqual(inspectHtml(url,200,new Headers(),head+'<h1>Gamis</h1><script type="application/ld+json">{"@type":"Product"}</script>').issues,[]);
 const broken=inspectHtml(url,200,new Headers({'X-Robots-Tag':'noindex'}),'<head><link rel="canonical" href="'+site+'/"></head>');
 for(const i of ['canonical_mismatch','noindex','title_missing','description_missing','h1_missing','product_schema_missing'])assert.ok(broken.issues.includes(i as typeof broken.issues[number]));
 assert.deepEqual(inspectHtml(url,301,new Headers(),'').issues,['redirect']);
 assert.deepEqual(inspectHtml(url,503,new Headers(),'').issues,['http_error']);
});
test('report validation limits origins and separates missing Google data from zero',()=>{
 const now=Date.parse('2026-12-14T00:00:00Z'),report:SeoReport={version:1,checked_at:new Date(now).toISOString(),sitemaps:[{url:site+'/sitemap.xml',ok:true,count:1},{url:site+'/journal/sitemap.xml',ok:true,count:0}],discovered:1,pages:[{url:site+'/',status:200,issues:[]}],google:{state:'not_connected',start:'2026-11-12',end:'2026-12-11',totals:null,daily:[],queries:[],inspection:[]}};
 assert.ok(validReport(report,now));
 assert.equal(validReport({...report,pages:[{url:'https://studio.ootd.web.id/',status:200,issues:[]}]},now),false);
 assert.equal(validReport({...report,google:{...report.google,inspection:[{url:site+'/?produk=other',verdict:'PASS',coverage:'Indexed'}]}},now),false);
 assert.equal(validReport(report,now+86400001),false);
 const p={repository_id:'1474764182',repository:'ootd-webid/ootd',ref:'refs/heads/main',workflow_ref:'ootd-webid/ootd/.github/workflows/seo-monitor.yml@refs/heads/main',event_name:'schedule'};
 assert.ok(trustedSeoWorkflow(p));assert.equal(trustedSeoWorkflow({...p,ref:'refs/heads/feature'}),false);assert.equal(trustedSeoWorkflow({...p,event_name:'pull_request'}),false);
});

test('Search Console OAuth requires only readonly scope and rejects redirects',async()=>{
 const config=JSON.stringify({client_id:'example.apps.googleusercontent.com',client_secret:'mock',refresh_token:'mock'});
 const scope='https://www.googleapis.com/auth/webmasters.readonly';
 const mock=(grant:string):typeof fetch=>async(url,options)=>{
  assert.equal(url,'https://oauth2.googleapis.com/token');
  assert.equal(options?.redirect,'error');
  assert.equal((options?.body as URLSearchParams).get('grant_type'),'refresh_token');
  return Response.json({scope:grant,token_type:'Bearer',access_token:'mock'});
 };
 assert.equal(await refreshSearchToken(config,mock(scope)),'mock');
 await assert.rejects(refreshSearchToken(config,mock(scope+' openid')),/google_scope/);
 await assert.rejects(refreshSearchToken('{}',mock(scope)),/google_config/);
 await assert.rejects(refreshSearchToken(config,async()=>new Response(null,{status:403})),/google_auth/);
});
