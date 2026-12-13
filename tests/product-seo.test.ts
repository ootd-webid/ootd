import test from 'node:test';import assert from 'node:assert/strict';
import {safeTitle,retrievedMarketplace,affiliateMarketplace} from '../supabase/functions/ootd-caption/product-seo';
test('SEO title is bounded and rejects spam, markup and URL',()=>{assert.equal(safeTitle('Gamis   Zeyna Motif Bunga','Asli'),'Gamis Zeyna Motif Bunga');for(const value of ['<script>test</script>','Gamis VIRAL','Gamis #élegan','Gamis #123','https://example.com','x'.repeat(121),null])assert.equal(safeTitle(value,'Asli'),'Asli');});
test('URL context requires successful retrieval within matching marketplace',()=>{const link='https://s.shopee.co.id/abc';const candidate=(retrievedUrl:string,urlRetrievalStatus:string)=>({urlContextMetadata:{urlMetadata:[{retrievedUrl,urlRetrievalStatus}]}});assert.equal(retrievedMarketplace(candidate(link,'URL_RETRIEVAL_STATUS_SUCCESS'),link),true);assert.equal(retrievedMarketplace(candidate('https://shopee.co.id/produk','URL_RETRIEVAL_STATUS_SUCCESS'),link),false);assert.equal(retrievedMarketplace(candidate('https://tokopedia.com/produk','URL_RETRIEVAL_STATUS_SUCCESS'),link),false);assert.equal(retrievedMarketplace(candidate(link,'URL_RETRIEVAL_STATUS_ERROR'),link),false);assert.equal(retrievedMarketplace({},link),false);assert.equal(affiliateMarketplace('https://shopee.co.id.evil.invalid/x'),undefined);});

test('same marketplace is insufficient; canonical product identifiers must match',()=>{const candidate=(retrievedUrl:string)=>({urlContextMetadata:{urlMetadata:[{retrievedUrl,urlRetrievalStatus:'URL_RETRIEVAL_STATUS_SUCCESS'}]}});const original='https://shopee.co.id/product/123/456?utm_source=affiliate';assert.equal(retrievedMarketplace(candidate('https://shopee.co.id/gamis-i.123.456'),original),true);assert.equal(retrievedMarketplace(candidate('https://shopee.co.id/gamis-i.123.457'),original),false);assert.equal(retrievedMarketplace(candidate('https://s.shopee.co.id/other'),'https://s.shopee.co.id/abc'),false);});

test('SEO titles reject repeated keyword stuffing and false discovery labels',()=>{for(const value of ['Gamis gamis gamis motif bunga','Baju Koko FYP','Baju Koko trending'])assert.equal(safeTitle(value,'Asli'),'Asli');assert.equal(safeTitle('Baju Koko Embos','Asli','Baju Koko Embos Lengan Panjang'),'Baju Koko Embos');});

test('only controlled equivalent title phrases are accepted',()=>{assert.equal(safeTitle('Rok Panjang Luna','Asli','Long skirt Luna'),'Rok Panjang Luna');assert.equal(safeTitle('Rok Panjang Katun','Asli','Long skirt bengalin'),'Asli');assert.equal(safeTitle('Rok Panjang Saku','Asli','Long skirt tanpa saku'),'Asli');});

test('Lazada link recognition remains strict and retrieval cannot assume product identity',()=>{
 const link='https://s.lazada.co.id/s.example';
 assert.equal(affiliateMarketplace(link),'lazada');
 assert.equal(affiliateMarketplace('https://www.lazada.co.id/products/example.html'),'lazada');
 for(const bad of ['https://lazada.co.id.evil.invalid/p','http://s.lazada.co.id/a','https://x@s.lazada.co.id/a'])assert.equal(affiliateMarketplace(bad),undefined);
 const candidate=(url:string)=>({urlContextMetadata:{urlMetadata:[{retrievedUrl:url,urlRetrievalStatus:'URL_RETRIEVAL_STATUS_SUCCESS'}]}});
 assert.equal(retrievedMarketplace(candidate(link),link),true);
 assert.equal(retrievedMarketplace(candidate('https://s.lazada.co.id/s.other'),link),false);
});
