import {test} from 'node:test';
import assert from 'node:assert/strict';
import {matchLocalCatalog,parseLocalCatalogQuery,requiresLocalCatalogMatch} from '../lib/contextual-catalog-search';
import type {Product} from '../lib/catalog-types';
const p=(patch:Partial<Product>={}):Product=>({id:'p',slug:'p',name:'Jilbab Basic',note:'',price:150000,category_id:'hijab',audience:'women',colors:['Hitam'],sizes:['M'],status:'active',...patch} as Product);
const match=(q:string,product=p())=>matchLocalCatalog(product,'Busana Muslim',parseLocalCatalogQuery(q));
test('local search understands conservative synonyms and recorded variant metadata',()=>{
 assert.equal(match('cari kerudung black wanita'),true);
 assert.equal(match('hijab ukuran M'),true);
 assert.equal(match('hijab M'),true);
 assert.equal(match('hijab silk'),false);
 assert.equal(match('peci hitam'),false);
 assert.equal(match('hijab merah'),false);
 assert.equal(match('jilb'),true);
});
test('budget expressions are inclusive or exclusive as requested',()=>{
 assert.equal(match('jilbab maksimal Rp150.000'),true);
 assert.equal(match('jilbab di bawah Rp150 ribu'),false);
 assert.equal(match('jilbab kurang dari 151rb'),true);
 assert.equal(match('sampai Rp1,2 juta'),true);
 assert.equal(match('maksimal 150rb',p({price:0})),false);
 assert.equal(match('jilbab maksimal 200rb hingga 100rb'),false);
 assert.equal(parseLocalCatalogQuery('maksimal Rp999999999 juta').invalid,true);
});

test('explicit product, occasion and budget constraints are local and cannot become budget-only results',()=>{
 const query=parseLocalCatalogQuery('Aku mau gamis kondangan di bawah Rp150 ribu,');
 const good=p({name:'Gamis pesta',note:'Untuk pernikahan',price:145000});
 assert.equal(query.budget,149999);
 assert.equal(requiresLocalCatalogMatch(query),true);
 assert.equal(matchLocalCatalog(good,'Busana Muslim',query),true);
 assert.equal(matchLocalCatalog(p({price:100000}),'Hijab',query),false);
 assert.equal(matchLocalCatalog(p({name:'Gamis harian',price:100000}),'Busana Muslim',query),false);
 assert.equal(matchLocalCatalog({...good,price:150000},'Busana Muslim',query),false);
 assert.equal(matchLocalCatalog({...good,price:0},'Busana Muslim',query),false);
 assert.equal(requiresLocalCatalogMatch(parseLocalCatalogQuery('gamis kondangan')),true);
 assert.equal(requiresLocalCatalogMatch(parseLocalCatalogQuery('inspirasi elegan')),false);
});
test('natural budget and exact short variant tokens',()=>{
 assert.equal(parseLocalCatalogQuery('budget 250 ribu').budget,250000);
 assert.equal(parseLocalCatalogQuery('anggaran Rp1,2 juta').budget,1200000);
 assert.equal(parseLocalCatalogQuery('maksimal 100rb, hingga 90rb').budget,90000);
 assert.equal(match('hijab ukuran S'),false);
 assert.equal(match('hijab ukuran S',p({sizes:['S']})),true);
});
