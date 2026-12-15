import test from 'node:test';import assert from 'node:assert/strict';
import type {Product} from '../lib/catalog-types';
import {colorMatches} from '../lib/visual-discovery';
import {emptyFinder} from '../lib/fashion-finder';
import {parseOwned,toggleOwned} from '../lib/wardrobe';
const p=(id:string,patch:Partial<Product>={}):Product=>({id,slug:id,name:id,category_id:'cat',audience:'women',status:'active',price:100000,colors:['Navy'],created_at:'2026-12-01',...patch} as Product);
test('photo color matching respects recorded variants, availability, segment and budget',()=>{const rows=[p('good'),p('wrong',{colors:['Merah']}),p('unknown',{colors:[]}),p('sold',{status:'soldout'}),p('expensive',{price:100001}),p('men',{audience:'men'}),p('other',{category_id:'other'})];assert.deepEqual(colorMatches(rows,'biru',{...emptyFinder,audience:'women',category:'cat',budget:'100000'}).map(x=>x.id),['good']);});
test('ownership is explicit, deduplicated, bounded and removable',()=>{assert.deepEqual(parseOwned(['a','a',null,'b']),['a','b']);assert.deepEqual(toggleOwned(['a'],'a'),[]);assert.deepEqual(toggleOwned([],'a'),['a']);assert.equal(parseOwned(Array.from({length:400},(_,i)=>String(i))).length,300);});

test('photo match prioritizes explicit variant evidence, never assumes photo order',()=>{
 const generic=p('generic',{product_images:[{id:'a',alt:'Foto produk',position:0}]});
 const exact=p('exact',{product_images:[{id:'b',alt:'Navy',position:0}]});
 assert.deepEqual(colorMatches([generic,exact],'biru',emptyFinder).map(x=>x.id),['exact','generic']);
});
