import test from 'node:test';
import assert from 'node:assert/strict';
import {importFacts,importedProduct,verifiedImportFacts,importPrompt} from '../supabase/functions/ootd-caption/product-import';
import {contextualDraft} from '../supabase/functions/ootd-caption/catalog-description';
test('Shopee paste retains explicit price and exact affiliate link',()=>{
 const raw='Gamis wanita A-line\nRp129.000\nhttps://s.shopee.co.id/abc?x=1&y=2';
 assert.deepEqual(importFacts(raw),{price:129000,links:['https://s.shopee.co.id/abc?x=1&y=2']});
 const result=importedProduct(raw,{facts:['Gamis wanita A-line'],title:'Gamis wanita A-line',description:'Gamis wanita dengan potongan A-line.',slug:'busana-muslim',audience:'women'});
 assert.equal(result.title,'Gamis wanita A-line');assert.equal(result.description,'Gamis wanita dengan potongan A-line.');assert.equal(result.price,129000);
});
test('ambiguous prices and unknown links do not get invented',()=>{
 assert.equal(importFacts('Gamis Rp100.000 - Rp120.000').price,null);
 assert.equal(importFacts('Gamis').price,null);
 assert.deepEqual(importFacts('Gamis https://example.org/product').links,[]);
});
test('descriptions cannot contain source commentary',()=>{
 assert.equal(contextualDraft('Berdasarkan informasi produk, gamis memiliki potongan A-line.','Gamis A-line'),null);
 assert.equal(contextualDraft('Gamis dengan potongan A-line.','Gamis A-line'),'Gamis dengan potongan A-line.');
});

test('import evidence is a bounded source quotation, not invented specifications',()=>{
 const raw='Rok panjang wanita bengalin semi A-line';
 assert.deepEqual(verifiedImportFacts(raw,['Rok panjang','bengalin','katun','semi A-line','Rp90000']),['Rok panjang','bengalin','semi A-line']);
 assert.deepEqual(verifiedImportFacts('Rok tanpa saku',['saku']),[]);
 const fallback=importedProduct(raw,{title:'Rok panjang wanita',description:'Rok panjang berbahan katun.',facts:['katun']});assert.equal(fallback.description_source,'local');assert.equal(fallback.description,'Rok panjang wanita bengalin semi A-line.');assert.doesNotMatch(fallback.description,/katun/);
 assert.ok(importPrompt(raw).includes('slug adalah kode kategori resmi'));
});

test('actual Shopee share text: single line, price followed by period, exact URL, sarung classification',()=>{
 const raw='Cek Wadimor - Sarung Bordir Pintu Aceh Motif Timbul Keren Sarung Sholat Pria Dewasa Terbaru Lebaran dengan harga Rp137.496. Dapatkan di Shopee sekarang! https://s.shopee.co.id/1Lhx9IlNir';
 const result=importedProduct(raw,{facts:['Wadimor','Sarung Bordir Pintu Aceh Motif Timbul','Sarung Sholat Pria Dewasa'],title:'Sarung Bordir Wadimor Pintu Aceh Motif Timbul Pria Dewasa',description:'Sarung Wadimor untuk pria dewasa dengan motif timbul dan detail bordir Pintu Aceh. Bisa dipadukan dengan baju koko untuk salat.',slug:'busana-muslim',audience:'men'});
 assert.equal(result.price,137496);assert.equal(result.link,'https://s.shopee.co.id/1Lhx9IlNir');assert.equal(result.title,'Sarung Bordir Wadimor Pintu Aceh Motif Timbul Pria Dewasa');assert.match(result.description,/motif timbul/);assert.equal(result.category,'Busana Muslim');assert.equal(result.audience,'men');
 const local=importedProduct(raw,null);assert.equal(local.price,137496);assert.equal(local.link,result.link);assert.equal(local.category,'Busana Muslim');assert.equal(local.audience,'men');assert.ok(!/Cek |Rp|Shopee|https|Terbaru Lebaran/i.test(local.title));
 assert.ok(!importPrompt(raw).includes(result.link));
});
test('price parser allows terminal punctuation but not malformed decimals',()=>{
 assert.equal(importFacts('Sarung Rp137.496. Dapatkan di Shopee').price,137496);
 assert.equal(importFacts('Sarung Rp137.496, ukuran dewasa').price,137496);
 assert.equal(importFacts('Sarung Rp137.496,50').price,null);
 assert.equal(importFacts('Sarung Rp137.496. - Rp150.000').price,null);
});

test('local import preserves description, negation, price and link without inventing facts',()=>{
 const raw='Gamis rayon tanpa saku\nWarna hitam\nHarga: Rp129.000\nhttps://s.shopee.co.id/abc';
 const result=importedProduct(raw,null);
 assert.equal(result.description_source,'local');assert.match(result.description,/tanpa saku/);assert.match(result.description,/Warna hitam/);assert.doesNotMatch(result.description,/https|Rp129|Harga:/);assert.equal(result.price,129000);
});

test('Lazada import preserves exact URL and separates size range from price',()=>{
 const link='https://s.lazada.co.id/s.example';
 const raw='Cek Peci Hitam Purboyo ukuran 9-10-11 cm dengan harga Rp75.000. Dapatkan di Lazada sekarang! '+link;
 const result=importedProduct(raw,null);
 assert.equal(result.price,75000);
 assert.equal(result.link,link);
 assert.match(result.title,/Peci Hitam Purboyo/);
 assert.doesNotMatch(result.title,/Lazada|Rp|https/);
 assert.doesNotMatch(result.description,/Lazada|Rp|https/);
 assert.equal(importFacts('Peci Rp75.000 - 90.000').price,null);
 assert.equal(importFacts('Peci 75.000 - Rp90.000').price,null);
 assert.equal(importFacts('Peci Rp75.000- Rp90.000').price,null);
});

test('marketplace URL tokens cannot support generated product identity or facts',()=>{
 const raw='Peci Purboyo Hitam dengan harga Rp75.000. Dapatkan di Lazada sekarang! https://s.lazada.co.id/katun';
 assert.deepEqual(verifiedImportFacts(raw,['Peci Purboyo','katun','Lazada']),['Peci Purboyo']);
 assert.equal(importedProduct(raw,{title:'Peci Katun Purboyo'}).title,importedProduct(raw,null).title);
});
