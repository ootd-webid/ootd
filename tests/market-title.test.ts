import test from 'node:test';import assert from 'node:assert/strict';import {marketData} from '../supabase/functions/ootd-caption/market-data';
test('automatic title requires visible matching heading evidence',()=>{
 assert.equal(marketData({title:'Pashmina Rayon Akbar'},true).title,undefined);
 assert.equal(marketData({title:'Pashmina Rayon Akbar',title_evidence:'Produk lain'},true).title,undefined);
 assert.equal(marketData({title:'Pashmina Rayon Akbar',title_evidence:'Pashmina Rayon Akbar'},false).title,undefined);
 assert.equal(marketData({title:'Pashmina Rayon Akbar',title_evidence:'Pashmina Rayon Akbar'},true).title,'Pashmina Rayon Akbar');
 assert.equal(marketData({title:'Pashmina VIRAL',title_evidence:'Pashmina VIRAL'},true).title,undefined);
});
