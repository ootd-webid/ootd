import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {Product} from '../lib/catalog-types';
import {buildOutfit,checkOutfit,outfitKind,outfitOptions,outfitShareText} from '../lib/outfit-builder';
import {emptySwipe,swipeChoice,swipeDeck,parseSwipe} from '../lib/style-swipe';
const p=(id:string,name:string,patch:Partial<Product>={}):Product=>({id,slug:id,name,status:'active',price:50000,category_id:'generic',audience:'women',colors:['Hitam'],created_at:'2026-12-01',note:'',...patch} as Product);
const products=[p('dress','Gamis A',{price:100000}),p('top','Baju B'),p('bottom','Celana C'),p('hijab','Hijab D'),p('bag','Tas E'),p('men','Peci F',{audience:'men'}),p('unknown','Tas G',{price:0}),p('sold','Sepatu H',{status:'soldout'}),p('unclear','Produk I')];
test('onepiece and bottom are exclusive; invalid and unavailable items cannot be used',()=>{
 assert.equal(outfitKind(products[0],[]),'onepiece');
 assert.ok(checkOutfit({core:'dress',bottom:'bottom'},products,[],'250000').error);
 assert.ok(checkOutfit({core:'dress',bag:'unknown'},products,[],'250000').error);
 assert.ok(checkOutfit({core:'dress',accessory:'men'},products,[],'250000').error);
 assert.ok(checkOutfit({core:'missing'},products,[],'250000').error);
 assert.equal(outfitOptions('shoes',{},products,[],'250000').length,0);
});
test('solver preserves locks and total, no fabricated matches, no over-budget share',()=>{
 const a=buildOutfit(products,[],'150000',{core:'dress'},['core'],1,'women');
 assert.equal(a.outfit.core,'dress');assert.equal(a.outfit.bottom,undefined);assert.equal(a.error,'');assert.ok(checkOutfit(a.outfit,products,[],'150000').total<=150000);
 assert.equal(buildOutfit(products,[],'90000',{core:'dress'},['core']).outfit.core,'dress');
 assert.ok(buildOutfit(products,[],'90000',{core:'dress'},['core']).error);
 assert.ok(buildOutfit([],[],'100000').error);
 assert.equal(outfitShareText({core:'dress',bag:'bag'},products,[],'120000'),'');
 assert.match(outfitShareText(a.outfit,products,[],'150000'),/https:\/\/ootd.web.id\/\?produk=dress/);
});
test('swipe is explicit, bounded, deduplicated and reversible',()=>{
 let v=swipeChoice(emptySwipe(),'dress',true);v=swipeChoice(v,'dress',false);
 assert.deepEqual(v,{liked:[],skipped:['dress']});
 assert.ok(!swipeDeck(products,v).some(p=>['dress','sold','unknown'].includes(p.id)));
 assert.equal(parseSwipe({liked:['x','x'],skipped:['x','y']}).skipped[0],'y');
 assert.equal(parseSwipe({liked:Array.from({length:150},(_,i)=>String(i))}).liked.length,100);
});

test('changing segment invalidates an existing outfit until compatible items are selected',()=>{
 assert.ok(checkOutfit({core:'top'},products,[],'150000','men').error);
 assert.equal(checkOutfit({core:'top'},products,[],'150000','women').error,'');
 assert.deepEqual(outfitOptions('bag',{core:'top'},products,[],'150000','men'),[]);
});

test('when budget permits, a viable top and bottom take priority over an incomplete top',()=>{
 const list=[p('a','Baju A',{price:90000}),p('b','Baju B',{price:40000}),p('c','Celana C',{price:40000})];
 for(let seed=0;seed<5;seed++){const result=buildOutfit(list,[],'100000',{},[],seed,'women');
 assert.equal(result.outfit.core,'b');assert.equal(result.outfit.bottom,'c');}
});
