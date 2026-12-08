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
 assert.equal(importedProduct(raw,{title:'Rok panjang wanita',description:'Rok panjang berbahan katun.',facts:['katun']}).description,'');
 assert.ok(importPrompt(raw).includes('slug adalah kode kategori resmi'));
});
