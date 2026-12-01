import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readCatalogFilters,relatedProducts} from '../lib/catalog-ui';
import type {Product,Look} from '../lib/catalog-types';
test('valid shared catalogue filters are preserved',()=>{
  assert.deepEqual(readCatalogFilters(new URLSearchParams('kategori=atasan&urut=rendah&q=linen&cepat=hemat'),['atasan']),{kategori:'atasan',urut:'rendah',q:'linen',cepat:'hemat',segmen:''});
});
test('invalid URL filters recover to defaults',()=>{
  assert.deepEqual(readCatalogFilters(new URLSearchParams('kategori=invalid&urut=invalid&cepat=invalid'),['atasan']),{kategori:'',urut:'baru',q:'',cepat:'',segmen:''});
});
test('recommendations exclude current and unavailable products and deduplicate',()=>{
  const products=['a','b','c'].map(id=>({id} as Product));
  const looks=[{outfit_set_items:[{product_id:'a'},{product_id:'b'},{product_id:'removed'}]},{outfit_set_items:[{product_id:'a'},{product_id:'b'}]},{outfit_set_items:[{product_id:'c'}]}] as Look[];
  assert.deepEqual(relatedProducts('a',products,looks).map(p=>p.id),['b']);
});

test('valid segment URL filters persist and invalid segments are ignored',()=>{assert.equal(readCatalogFilters(new URLSearchParams('segmen=men'),[]).segmen,'men');assert.equal(readCatalogFilters(new URLSearchParams('segmen=bad'),[]).segmen,'');});

test('old gamis and abaya links map to Busana Muslim',()=>{for(const slug of ['gamis','abaya'])assert.equal(readCatalogFilters(new URLSearchParams('kategori='+slug),['busana-muslim']).kategori,'busana-muslim');});

test('retired popularity filters fall back to newest',()=>{const result=readCatalogFilters(new URLSearchParams('urut=laris&cepat=laris'),[]);assert.equal(result.urut,'baru');assert.equal(result.cepat,'');});
