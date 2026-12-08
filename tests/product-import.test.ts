import test from 'node:test';
import assert from 'node:assert/strict';
import {importFacts,importedProduct} from '../supabase/functions/ootd-caption/product-import';
import {contextualDraft} from '../supabase/functions/ootd-caption/catalog-description';
test('Shopee paste retains explicit price and exact affiliate link',()=>{
 const raw='Gamis wanita A-line\nRp129.000\nhttps://s.shopee.co.id/abc?x=1&y=2';
 assert.deepEqual(importFacts(raw),{price:129000,links:['https://s.shopee.co.id/abc?x=1&y=2']});
 const result=importedProduct(raw,{title:'Gamis wanita A-line',description:'Gamis wanita dengan potongan A-line.',slug:'busana-muslim',audience:'women'});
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
