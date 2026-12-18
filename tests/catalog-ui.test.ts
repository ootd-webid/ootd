import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readCatalogFilters,relatedProducts,readTabletColumns,nextTabletColumns,stepPhotoIndex} from '../lib/catalog-ui';
import type {Product,Look} from '../lib/catalog-types';
test('valid shared catalogue filters are preserved',()=>{
  assert.deepEqual(readCatalogFilters(new URLSearchParams('kategori=atasan&urut=rendah&q=linen&cepat=hemat'),['atasan']),{kategori:'atasan',urut:'rendah',q:'linen',cepat:'hemat',segmen:''});
});
test('invalid URL filters recover to defaults',()=>{
  assert.deepEqual(readCatalogFilters(new URLSearchParams('kategori=invalid&urut=invalid&cepat=invalid'),['atasan']),{kategori:'',urut:'baru',q:'',cepat:'',segmen:''});
});
test('recommendations exclude current and unavailable products and deduplicate',()=>{
  const products=['a','b','c'].map(id=>({id,slug:id,status:'active',category_id:id} as Product));
  const looks=[{outfit_set_items:[{product_id:'a'},{product_id:'b'},{product_id:'removed'}]},{outfit_set_items:[{product_id:'a'},{product_id:'b'}]},{outfit_set_items:[{product_id:'c'}]}] as Look[];
  assert.deepEqual(relatedProducts('a',products,looks).map(p=>p.id),['b']);
});

test('valid segment URL filters persist and invalid segments are ignored',()=>{assert.equal(readCatalogFilters(new URLSearchParams('segmen=men'),[]).segmen,'men');assert.equal(readCatalogFilters(new URLSearchParams('segmen=bad'),[]).segmen,'');});

test('old gamis and abaya links map to Busana Muslim',()=>{for(const slug of ['gamis','abaya'])assert.equal(readCatalogFilters(new URLSearchParams('kategori='+slug),['busana-muslim']).kategori,'busana-muslim');});

test('retired popularity filters fall back to newest',()=>{const result=readCatalogFilters(new URLSearchParams('urut=laris&cepat=laris'),[]);assert.equal(result.urut,'baru');assert.equal(result.cepat,'');});

test('tablet grid cycles 2, 3, 4 and safely reads saved preference',()=>{assert.deepEqual([nextTabletColumns(2),nextTabletColumns(3),nextTabletColumns(4)],[3,4,2]);for(const value of [null,undefined,'5','invalid',3])assert.equal(readTabletColumns(value),2);assert.equal(readTabletColumns('3'),3);assert.equal(readTabletColumns('4'),4);});

import {rankRelated} from '../lib/recommendations';
test('related products respect segment, catalogue availability and curated pairings',()=>{
 const p=(id:string,patch:Partial<Product>={}):Product=>({id,slug:id,name:id,status:'active',category_id:'c',audience:'women',created_at:'2026-12-01',product_images:[],...patch} as Product);
 const current=p('current'),same=p('same'),photo=p('photo',{product_images:[{id:'x',alt:'',position:0}]}),sold=p('sold',{status:'soldout'}),men=p('men',{audience:'men'}),kids=p('kids',{audience:'kids'}),other=p('other',{category_id:'d'}),pair=p('pair',{category_id:'d'});
 const looks=[{outfit_set_items:[{product_id:'current'},{product_id:'pair'}]}] as Look[];
 assert.deepEqual(rankRelated(current,[current,same,photo,sold,men,kids,other,pair,same],looks).map(x=>x.id),['pair','photo','same']);
});

test('full-screen photo navigation wraps and excludes video positions',()=>{assert.equal(stepPhotoIndex(0,3,-1),2);assert.equal(stepPhotoIndex(2,3,1),0);assert.equal(stepPhotoIndex(1,3,1),2);assert.equal(stepPhotoIndex(1,3,-1),0);assert.equal(stepPhotoIndex(0,1,1),0);assert.equal(stepPhotoIndex(0,0,-1),0);});

import {catalogImageSizes} from '../lib/catalog-image-sizes';
test('catalog image sizes follow phone, tablet preference and desktop breakpoints',()=>{assert.ok(catalogImageSizes().startsWith('(max-width: 359px) calc(50vw - 15px), (max-width: 620px) calc(50vw - 19px)'));assert.match(catalogImageSizes(4),/1199px\) 25vw/);assert.match(catalogImageSizes(3),/1366px\) and \(pointer: coarse\) 33\.34vw/);assert.match(catalogImageSizes(),/1536px\) 16\.67vw, 20vw$/);});

test('related products use known color overlap without overriding audience or image availability',()=>{
 const p=(id:string,patch:Partial<Product>={}):Product=>({id,slug:id,status:'active',category_id:'c',audience:'women',colors:[],created_at:'2026-12-01',product_images:[],...patch} as Product);
 const current=p('current',{colors:['Navy']});
 const overlap=p('overlap',{colors:['biru'],created_at:'2026-11-01'});
 const newer=p('newer',{colors:['merah'],created_at:'2026-12-02'});
 const photo=p('photo',{product_images:[{id:'x',alt:'',position:0}]});
 const incompatible=p('incompatible',{audience:'men',colors:['navy']});
 assert.deepEqual(rankRelated(current,[newer,overlap,photo,incompatible]).map(x=>x.id),['photo','overlap','newer']);
});

import {catalogPageWindow,readCatalogPage} from '../lib/catalog-ui';
test('catalog batches stop at 100 and respect current filtered page',()=>{
 assert.deepEqual(catalogPageWindow(223,1,125),{page:1,totalPages:3,offset:0,end:100});
 assert.deepEqual(catalogPageWindow(223,2,25),{page:2,totalPages:3,offset:100,end:125});
 assert.deepEqual(catalogPageWindow(223,3,25),{page:3,totalPages:3,offset:200,end:223});
 assert.equal(catalogPageWindow(23,3,25).page,1);
 assert.equal(catalogPageWindow(12,3,25,true).page,3);
 assert.equal(readCatalogPage(new URLSearchParams('page=-2')),1);
 assert.equal(readCatalogPage(new URLSearchParams('page=2')),2);
});
