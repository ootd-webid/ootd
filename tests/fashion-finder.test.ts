import {test} from 'node:test';
import assert from 'node:assert/strict';
import {emptyFinder,findFashion,parseFinderBudget,matchesPalette} from '../lib/fashion-finder';
import type {Product} from '../lib/catalog-types';
const product=(id:string,patch:Partial<Product>={}):Product=>({id,slug:id,name:id,status:'active',category_id:'hijab',audience:'women',price:100000,colors:['Biru'],created_at:'2026-12-01',...patch} as Product);
test('Finder uses active catalogue attributes and inclusive exact budgets',()=>{
 const products=[product('match'),product('price',{price:100001}),product('sold',{status:'soldout'}),product('color',{colors:['Merah']}),product('unknown',{colors:[]}),product('audience',{audience:'men'}),product('category',{category_id:'tas'}),product('zero',{price:0})];
 assert.deepEqual(findFashion(products,{audience:'women',category:'hijab',budget:'100000',color:'biru'}).map(p=>p.id),['match']);
 assert.equal(findFashion(products,{...emptyFinder,budget:'99999'}).length,0);
 assert.equal(findFashion(products,{...emptyFinder,budget:'invalid'}).length,0);
});
test('invalid budgets cannot silently remove the budget restriction',()=>{
 assert.equal(parseFinderBudget(''),null);assert.equal(parseFinderBudget('100000'),100000);
 for(const value of ['-1','0','1e5','100.000','1000000000'])assert.equal(parseFinderBudget(value),undefined);
});

test('color collections rely on exact recorded variants and still respect budgets',()=>{
 const items=[product('neutral',{colors:['Abu-abu']}),product('earth',{colors:['Khaki']}),product('unknown',{colors:['Mystery black']}),product('sold',{colors:['Putih'],status:'soldout'})];
 assert.deepEqual(findFashion(items,{...emptyFinder,palette:'netral',budget:'100000'}).map(p=>p.id),['neutral']);
 assert.equal(matchesPalette(items[1],'bumi'),true);
 assert.equal(matchesPalette(items[2],'netral'),false);
 assert.equal(findFashion(items,{...emptyFinder,palette:'netral',budget:'99999'}).length,0);
});
