import {test} from 'node:test';
import assert from 'node:assert/strict';
import {outfitPayload,hotspotPoint} from '../admin-client/outfit-model';
const a='11111111-1111-4111-8111-111111111111',b='22222222-2222-4222-8222-222222222222',c='33333333-3333-4333-8333-333333333333';
const input={title:' Set ',description:'',status:'draft',ids:[a,b],cover:c,custom:null,points:{[b]:{x:0,y:100}}};
test('outfit payload preserves order and zero-valued coordinates',()=>{const p=outfitPayload(input);assert.equal(p.set_title,'Set');assert.deepEqual(p.items,[{product_id:a,x:null,y:null},{product_id:b,x:0,y:100}]);});
test('outfit rejects duplicates, too few products, invalid points and ambiguous covers',()=>{assert.throws(()=>outfitPayload({...input,ids:[a,a]}));assert.throws(()=>outfitPayload({...input,ids:[a]}));assert.throws(()=>outfitPayload({...input,custom:c}));assert.throws(()=>outfitPayload({...input,cover:null}));assert.throws(()=>outfitPayload({...input,points:{[a]:{x:101,y:0}}}));assert.equal(outfitPayload({...input,cover:null,custom:c}).custom_cover,c);});
test('hotspot maps to bounded percentage coordinates',()=>{assert.deepEqual(hotspotPoint(100,50,200,200),{x:50,y:25});assert.deepEqual(hotspotPoint(-20,220,200,200),{x:0,y:100});assert.throws(()=>hotspotPoint(0,0,0,1));});
