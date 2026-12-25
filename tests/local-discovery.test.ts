import test from 'node:test';
import assert from 'node:assert/strict';
import {discoveryRank} from '../lib/local-discovery';
import {readCatalogFilters} from '../lib/catalog-ui';
import type {Product} from '../lib/catalog-types';
const product=(id:string,patch:Partial<Product>={}):Product=>({id,slug:id,name:id,status:'active',category_id:'hijab',audience:'women',price:100000,created_at:'2026-12-01',product_images:[],...patch} as Product);
test('personalized ranking favors compatible categories and prices without altering original catalog',()=>{
 const favorite=product('favorite'),similar=product('similar',{price:110000}),expensive=product('expensive',{price:900000}),other=product('other',{category_id:'tas',created_at:'2026-12-13'}),men=product('men',{audience:'men'}),sold=product('sold',{status:'soldout'});
 const items=[other,expensive,similar,men,sold];
 assert.equal(discoveryRank(items,[favorite,...items],[])[0].id,'other');
 assert.deepEqual(discoveryRank(items,[favorite,...items],['favorite']).map(x=>x.id).slice(0,2),['similar','expensive']);
 assert.equal(items[0].id,'other');
});
test('URL filters allow explicit discovery and budget presets, without enabling history',()=>{
 assert.equal(readCatalogFilters(new URLSearchParams('urut=untukmu&cepat=dilihat'),[]).urut,'untukmu');
 for(const preset of ['hemat100','hemat300'])assert.equal(readCatalogFilters(new URLSearchParams('cepat='+preset),[]).cepat,preset);
 assert.equal(readCatalogFilters(new URLSearchParams('cepat=dilihat'),[]).cepat,'');
});
