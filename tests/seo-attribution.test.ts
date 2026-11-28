import {test} from 'node:test';
import assert from 'node:assert/strict';
import {pageMeta,safeJsonLd,breadcrumbData,productData} from '../lib/seo';
import {trafficSource,referrerHost,affiliateHref,shareProduct,isPrefetch} from '../lib/attribution';
import type {Product} from '../lib/catalog';
test('metadata has canonical URL and an absolute social image',()=>{
  const m=pageMeta('/produk/baju','Baju',' Pilihan   kurator ','/foto/123');
  assert.deepEqual(m.alternates,{canonical:'https://ootd.web.id/produk/baju'});
  assert.equal(m.description,'Pilihan kurator');
  assert.equal(JSON.stringify(m.openGraph).includes('https://ootd.web.id/foto/123'),true);
  assert.equal(JSON.stringify(pageMeta('/','OOTD','').twitter).includes('https://ootd.web.id/social-card'),true);
});
test('JSON-LD cannot close a script element and does not invent a commercial offer',()=>{
  const p:Product={id:'1',name:'</script><script>alert(1)</script>',slug:'baju',note:'',product_images:[],price:50000,category_id:'c',marketplace:'shopee',sizes:[],colors:[],status:'active',price_checked_at:null,created_at:'2026-11-01',popularity:0};
  const value=productData(p);
  assert.equal('offers' in value,false);
  const json=safeJsonLd(value);
  assert.equal(json.includes('<'),false);
  assert.deepEqual(JSON.parse(json),value);
  assert.equal(breadcrumbData([{name:'Baju',path:'/produk/baju'}]).itemListElement[1].position,2);
});
test('attribution accepts only supported channels and prevents arbitrary redirect parameters',()=>{
  assert.equal(trafficSource('ig'),'Instagram');
  assert.equal(trafficSource('l.instagram.com'),'Instagram');
  assert.equal(trafficSource('tiktok.com.evil.example'),null);
  assert.equal(trafficSource('wa'),'WhatsApp');
  assert.equal(referrerHost('https://tiktok.com/private?q=secret'),'tiktok.com');
  assert.equal(referrerHost('file:///tmp/x'),'');
  assert.equal(affiliateHref('baju','TikTok'),'/go/baju?src=TikTok');
  assert.equal(affiliateHref('baju',null),'/go/baju');
  assert.equal(shareProduct('baju'),'https://ootd.web.id/produk/baju?src=wa');
  assert.equal(isPrefetch(new Headers({'sec-purpose':'prefetch;prerender'})),true);
  assert.equal(isPrefetch(new Headers()),false);
});
