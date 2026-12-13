import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {Look,Product} from '../lib/catalog-types';
import {visibleLooks,lookCover,lookProducts,coverMatches,purchasableLooks,lookHotspots} from '../lib/catalog-integrity';
const product=(id:string):Product=>({id,slug:id,name:id,price:100,category_id:'cat',marketplace:'shopee',note:'',sizes:[],colors:[],status:'active',price_checked_at:null,created_at:'2026-01-01',popularity:0,product_images:[{id:id+'-photo',alt:id,position:0}]});
const products=['a','b','c'].map(product);
const look:Look={id:'look',slug:'look',title:'Look',description:'',cover_url:'/foto/a-photo',outfit_set_items:['a','b','c'].map((product_id,position)=>({product_id,position,hotspot_x:20,hotspot_y:20}))};
test('incomplete outfits are not advertised and items retain their order',()=>{
  assert.equal(visibleLooks([look],[products[1]]).length,0);
  const [visible]=visibleLooks([look],[products[2],products[1]]);
  assert.deepEqual(lookProducts(visible,products).map(p=>p.id),['b','c']);
  assert.equal(look.outfit_set_items.length,3);
});
test('removed cover falls back to a visible item, without keeping incorrect hotspots',()=>{
  assert.equal(lookCover(look,products),'/foto/a-photo');
  assert.equal(lookCover(look,products.slice(1)),'/foto/b-photo');
  assert.equal(coverMatches(look,products.slice(1)),false);
  assert.equal(lookCover({...look,cover_url:'https://unknown.example/image'},[]),null);
  assert.equal(lookCover({...look,cover_url:'/sampul/123e4567-e89b-42d3-a456-426614174000'},[]),'/sampul/123e4567-e89b-42d3-a456-426614174000');
});

test('promoted looks require all original items, active and distinct',()=>{
 assert.equal(purchasableLooks([look],products).length,1);
 assert.equal(purchasableLooks([look],products.slice(1)).length,0);
 assert.equal(purchasableLooks([look],products.map(p=>p.id==='b'?{...p,status:'soldout'}:p)).length,0);
 assert.equal(purchasableLooks([{...look,outfit_set_items:[look.outfit_set_items[0],look.outfit_set_items[0]]}],products).length,0);
});

test('interactive hotspots exclude duplicates, invalid positions and fallback covers',()=>{
 const items=[{...look.outfit_set_items[0],hotspot_x:0,hotspot_y:100},{...look.outfit_set_items[1],hotspot_x:NaN},{...look.outfit_set_items[2],hotspot_y:101},look.outfit_set_items[0]];
 assert.deepEqual(lookHotspots({...look,outfit_set_items:items},products).map(h=>[h.product.id,h.x,h.y]),[['a',0,100]]);
 assert.deepEqual(lookHotspots(look,products.slice(1)),[]);
});
