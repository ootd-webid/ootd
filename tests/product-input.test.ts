import assert from 'node:assert/strict';
import test from 'node:test';
import {affiliateMarketplace,pastedMarketplaceLink} from '../lib/affiliate-marketplace';
import {affiliateMarketplace as edgeMarketplace} from '../supabase/functions/ootd-caption/product-seo';
import { productInput } from '../lib/product-input';
const item = { name:'Produk', marketplace:'shopee', affiliate_url:'https://s.shopee.co.id/abc', price:'100', category_id:'cfd39e58-1a57-4c3d-954d-952a81623791', status:'draft', note:'', sizes:'S, M', colors:'' };
test('validates the marketplace destination and normalizes sizes', () => {
  assert.deepEqual(productInput.parse(item).sizes,['S','M']);
  for (const affiliate_url of ['http://s.shopee.co.id/abc','https://shopee.co.id.example.com/abc','https://name@shopee.co.id/item','https://www.tokopedia.com/item']) {
    assert.equal(productInput.safeParse({...item,affiliate_url}).success,false);
  }
});
test('rejects zero, fractional and overflowing product prices', () => {
  for (const price of ['0','1.5','2147483648']) assert.equal(productInput.safeParse({...item,price}).success,false);
});

test('Lazada may be the primary marketplace with an approved URL',()=>{assert.equal(productInput.safeParse({...item,marketplace:'lazada',affiliate_url:'https://s.lazada.co.id/abc'}).success,true);assert.equal(productInput.safeParse({...item,marketplace:'lazada',affiliate_url:'https://lazada.co.id.evil.invalid/abc'}).success,false);});

test('TikTok Shop Indonesia share URLs work in the editor and Edge without changing tracking',()=>{
 const url='https://vt.tokopedia.com/t/ZS9hNmTVW8g5q-RBxFg/?ref=X%2BY&src=1';
 assert.equal(pastedMarketplaceLink('Lihat produk ini\n'+url+' sekarang'),url);
 assert.equal(productInput.parse({...item,marketplace:'tiktok_shop',affiliate_url:url}).affiliate_url,url);
 assert.equal(affiliateMarketplace(pastedMarketplaceLink(url+' https://example.org/a')),undefined);
 for(const identify of [affiliateMarketplace,edgeMarketplace]){
  assert.equal(identify(url),'tiktok_shop');
  assert.equal(identify('https://vt.tiktok.com/abc/'),'tiktok_shop');
  assert.equal(identify('https://tk.tokopedia.com/abc/'),'tokopedia');
  for(const bad of ['https://vt.tokopedia.com/t/','https://vt.tokopedia.com/login','https://vt.tokopedia.com.fake.invalid/t/id','https://user@vt.tokopedia.com/t/id','https://vt.tokopedia.com:9000/t/id','http://vt.tokopedia.com/t/id'])assert.equal(identify(bad),undefined);
 }
});
