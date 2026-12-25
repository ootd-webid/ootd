import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseCollections,addCollection,toggleCollectionProduct} from '../lib/personal-collections';
test('local collections sanitize names and reject duplicates and invalid IDs',()=>{
 const rows=addCollection([],'  Kerja  santai ','abc')!;
 assert.deepEqual(rows,[{id:'abc',name:'Kerja santai',productIds:[]}]);
 assert.equal(addCollection(rows,'KERJA SANTAI','def'),null);
 assert.equal(addCollection(rows,'','def'),null);
 assert.equal(addCollection(rows,'Valid','bad/id'),null);
 assert.deepEqual(parseCollections([null,{id:'abc',name:' A ',productIds:['p','p',4,null]},{id:'abc',name:'B'}]),[{id:'abc',name:'A',productIds:['p']}]);
});
test('collection membership is independent, deduplicated and bounded',()=>{
 let rows=addCollection(addCollection([],'Kerja','a')!,'Harian','b')!;
 rows=toggleCollectionProduct(rows,'a','p')!;
 rows=toggleCollectionProduct(rows,'b','p')!;
 assert.deepEqual(rows.map(c=>c.productIds),[['p'],['p']]);
 assert.deepEqual(toggleCollectionProduct(rows,'a','p')!.map(c=>c.productIds),[[],['p']]);
 assert.equal(toggleCollectionProduct(rows,'missing','p'),null);
 let full=rows;
 for(let i=0;i<99;i++)full=toggleCollectionProduct(full,'a','p'+i)!;
 assert.equal(toggleCollectionProduct(full,'a','extra'),null);
 let many=rows;
 for(let i=0;i<10;i++)many=addCollection(many,'Set '+i,'id'+i)!;
 assert.equal(addCollection(many,'Extra','x'),null);
});
