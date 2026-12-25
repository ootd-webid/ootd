import test from 'node:test';
import assert from 'node:assert/strict';
import {classificationResponse,importProductResponse,descriptionResponse} from '../lib/product-generation-response';
test('Studio accepts real Groq import and category contracts',()=>{
 const input={title:'Gamis rayon',description:'Gamis berbahan rayon.',price:129000,link:'https://s.shopee.co.id/abc',category:'Busana Muslim',audience:'women'};
 for(const source of ['groq','openai','gemini','local','ai'])assert.ok(importProductResponse.safeParse({...input,source}).success);
 assert.ok(importProductResponse.safeParse({...input,source:'groq',description_source:'local'}).success);
 for(const source of ['groq','openai','gemini','keyword'])assert.ok(classificationResponse.safeParse({category_id:'230f58b1-c1af-49fb-8fdb-77bacad9d0e9',name:'Busana Muslim',source,audience:'women'}).success);
 assert.equal(descriptionResponse.parse({description:'Gamis berbahan rayon.',source:'groq'}).source,'groq');
 assert.equal(importProductResponse.safeParse({...input,source:'unknown'}).success,false);
 assert.equal(descriptionResponse.safeParse({description:'',source:'groq'}).success,false);
});

test('Studio accepts explicit expansion and marketplace status without breaking older replies',()=>{const a=descriptionResponse.parse({description:'Gamis rayon dengan motif malaman.',source:'gemini',link_status:'retrieved',expanded:true});assert.equal(a.link_status,'retrieved');assert.equal(a.expanded,true);assert.equal(descriptionResponse.parse({description:'Deskripsi lama.',source:'local',link_status:'unavailable',expanded:false}).expanded,false);assert.equal(descriptionResponse.safeParse({description:'Teks',source:'gemini',link_status:'invented',expanded:true}).success,false);});
