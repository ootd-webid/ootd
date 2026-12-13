import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyDiscovery,parseDiscovery,addRecent,recentProducts,discoveryRank} from '../lib/local-discovery';
import {readCatalogFilters} from '../lib/catalog-ui';
import type {Product} from '../lib/catalog-types';
const now=Date.parse('2026-12-14T00:00:00Z');
const product=(id:string,patch:Partial<Product>={}):Product=>({id,slug:id,name:id,status:'active',category_id:'hijab',audience:'women',price:100000,created_at:'2026-12-01',product_images:[],...patch} as Product);
test('history requires explicit opt-in and discards invalid or expired entries',()=>{
 assert.deepEqual(addRecent(emptyDiscovery(),'a',now),emptyDiscovery());
 const state=parseDiscovery({enabled:true,recent:[{id:'a',at:now-1},{id:'a',at:now-2},{id:'old',at:now-31*86400000},{id:'future',at:now+1},{id:'bad',at:'invalid'}]},now);
 assert.deepEqual(state.recent,[{id:'a',at:now-1}]);
 assert.deepEqual(addRecent(state,'a',now).recent,[{id:'a',at:now}]);
 let history=state;
 for(let i=0;i<40;i++)history=addRecent(history,'item-'+i,now);
 assert.equal(history.recent.length,30);
 assert.equal(history.recent[0].id,'item-39');
});
test('personalized ranking favors compatible categories and prices without altering original catalog',()=>{
 const favorite=product('favorite'),similar=product('similar',{price:110000}),expensive=product('expensive',{price:900000}),other=product('other',{category_id:'tas',created_at:'2026-12-13'}),men=product('men',{audience:'men'}),sold=product('sold',{status:'soldout'});
 const items=[other,expensive,similar,men,sold];
 assert.equal(discoveryRank(items,[favorite,...items],emptyDiscovery(),['favorite'])[0].id,'other');
 assert.deepEqual(discoveryRank(items,[favorite,...items],{enabled:true,recent:[]},['favorite']).map(x=>x.id).slice(0,2),['similar','expensive']);
 assert.equal(items[0].id,'other');
 assert.deepEqual(recentProducts([favorite,similar,sold],{enabled:true,recent:[{id:'similar',at:now},{id:'sold',at:now},{id:'favorite',at:now-1}]}).map(p=>p.id),['similar','favorite']);
});
test('URL filters allow explicit discovery and budget presets, without enabling history',()=>{
 assert.equal(readCatalogFilters(new URLSearchParams('urut=untukmu&cepat=dilihat'),[]).urut,'untukmu');
 for(const preset of ['hemat100','hemat300','dilihat'])assert.equal(readCatalogFilters(new URLSearchParams('cepat='+preset),[]).cepat,preset);
 assert.equal(emptyDiscovery().enabled,false);
});
