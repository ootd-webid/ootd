import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {Product} from '../lib/catalog-types';
import {emptyStylist,stylistMatches,dailyEdit,jakartaDay,cheaperAlternatives,toggleComparison,comparisonItems,sanitizeStylist} from '../lib/stylist';
const p=(id:string,patch:Partial<Product>={}):Product=>({id,slug:id,name:'Gamis '+id,category_id:'busana',audience:'women',price:100000,status:'active',colors:['Hitam'],sizes:[],note:'Gamis kondangan elegan',created_at:'2026-12-01',product_images:[],...patch} as Product);
test('Stylist keeps budget, category, color, audience and availability hard even for alternatives',()=>{
 const a=[p('exact'),p('unknown',{note:'Gamis'}),p('price',{price:150001}),p('zero',{price:0}),p('category',{category_id:'tas'}),p('color',{colors:[]}),p('segment',{audience:'men'}),p('sold',{status:'soldout'})];
 const result=stylistMatches(a,{...emptyStylist,occasion:'Kondangan',style:'Elegan',budget:'150000',category:'busana',color:'Hitam',audience:'women'});
 assert.deepEqual(result.exact.map(x=>x.id),['exact']);assert.deepEqual(result.alternatives.map(x=>x.id),['unknown']);
 assert.deepEqual(stylistMatches(a,{...emptyStylist,budget:'bad'}),{exact:[],alternatives:[]});
});
test('Daily edit is stable within Jakarta day and does not invent colors',()=>{
 const a=[p('one'),p('two',{colors:['Khaki']}),p('three',{colors:[],price:0})];
 const date=new Date('2026-12-14T17:01:00Z'),later=new Date('2026-12-15T16:59:00Z');
 assert.notEqual(jakartaDay(new Date('2026-12-14T16:59:00Z')),jakartaDay(date));
 assert.deepEqual(dailyEdit(a,emptyStylist,[],date),dailyEdit(a,emptyStylist,[],later));
 assert.ok(dailyEdit(a,emptyStylist,[],date).items.every(x=>x.colors.length>0&&x.price>0));
});
test('Cheaper alternatives preserve garment type and active status; comparison caps and dedupes',()=>{
 const a=[p('same',{price:80000}),p('other',{name:'Koko pria',price:70000}),p('sold',{status:'soldout',price:70000}),p('expensive',{price:120000}),p('zero',{price:0})];
 assert.deepEqual(cheaperAlternatives(p('current'),a).map(x=>x.id),['same']);
 assert.deepEqual(toggleComparison(['a','b','c'],'d'),['a','b','c']);
 assert.deepEqual(toggleComparison(['a','b','c'],'b'),['a','c']);
 assert.deepEqual(comparisonItems(['same','same','missing','sold','expensive'],a).map(x=>x.id),['same','sold']);
 assert.equal(sanitizeStylist({occasion:'invalid',budget:'abc'}).occasion,'');
});

import {comparisonChoices,comparisonGap} from '../lib/stylist';
import {productDetailParagraphs,contextualDraft} from '../supabase/functions/ootd-caption/catalog-description';
test('mobile comparison prioritizes matching garments, excludes selected and handles unknown prices',()=>{
 const base=p('base',{price:101550}),match=p('match',{price:110000}),other=p('other',{category_id:'pants'}),items=[base,other,match];
 assert.deepEqual(comparisonChoices(items,[base],'Serupa',[]),[match]);
 assert.deepEqual(comparisonChoices(items,[base],'Tersimpan',['other']),[other]);
 assert.equal(comparisonGap([base,match]),8450);
 assert.equal(comparisonGap([base,p('zero',{price:0})]),null);
});
test('public copy strips editor residue and keeps useful measurements',()=>{
 const note='Gamis *rayon premium*. Sedang Anda kelola di [OOTD Studio](\n* **Harga & Status:** di form edit produk berstatus Tayang\nPanjang 120 cm.';
 assert.deepEqual(productDetailParagraphs('Gamis',note),['Gamis rayon premium.','Panjang 120 cm.']);
 assert.equal(contextualDraft(note,note),null);
});

test('stylist ranks partial preference matches before unrelated alternatives',()=>{
 const rows=[p('unrelated',{note:'Gamis polos',created_at:'2026-12-15'}),p('partial',{note:'Gamis elegan',created_at:'2026-12-01'})];
 const result=stylistMatches(rows,{...emptyStylist,occasion:'Kondangan',style:'Elegan'});
 assert.deepEqual(result.alternatives.map(x=>x.id),['partial','unrelated']);
});
test('public text removes editor residue without removing useful factual sentences',()=>{
 assert.deepEqual(productDetailParagraphs('Gamis','**Gamis rayon.** Sedang Anda kelola di OOTD Studio.\n* **Bahan:** Rayon.\nSebagai AI, saya menyarankan.'),['Gamis rayon.','Bahan: Rayon.']);
});

test('Ibadah includes specific prayer wear even without the literal occasion in the description',()=>{
 const rows=[p('peci',{name:'Peci Hitam',note:'',audience:'men'}),p('mukena',{name:'Mukena Putih',note:'',audience:'women'}),p('sirwal',{name:'Celana Sirwal',note:'',audience:'men'}),p('tas',{name:'Tas',note:''})];
 const result=stylistMatches(rows,{...emptyStylist,occasion:'Ibadah'});
 assert.deepEqual(new Set(result.exact.map(x=>x.id)),new Set(['peci','mukena','sirwal']));
 assert.deepEqual(stylistMatches(rows,{...emptyStylist,occasion:'Ibadah',audience:'women'}).exact.map(x=>x.id),['mukena']);
});
