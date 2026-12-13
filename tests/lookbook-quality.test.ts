import test from 'node:test';import assert from 'node:assert/strict';
import {minimalEdit} from '../supabase/functions/ootd-cloudflare-lookbook/quality';
const photo=()=>{const bitmap=new Uint8Array(1024*1024*4);for(let y=0;y<1024;y++)for(let x=0;x<1024;x++){const i=(y*1024+x)*4,v=((x>>3)+(y>>3))%2?75:165;bitmap.set([v,v+15,v+25,255],i);}return {width:1024,height:1024,bitmap};};
test('auto fidelity accepts tiny tonal adjustment but rejects material color and texture changes',()=>{
 const a=photo(),b=photo();
 for(let i=0;i<b.bitmap.length;i+=4){b.bitmap[i]+=3;b.bitmap[i+1]+=3;b.bitmap[i+2]+=3;}
 assert.equal(minimalEdit(a,b).pass,true);
 for(let i=0;i<b.bitmap.length;i+=4)b.bitmap[i]=220;
 assert.equal(minimalEdit(a,b).pass,false);
 const c=photo();for(let y=256;y<384;y++)for(let x=256;x<384;x++){const i=(y*1024+x)*4;c.bitmap.set([200,20,20,255],i);}
 assert.equal(minimalEdit(a,c).pass,false);
 const d=photo();for(let i=0;i<d.bitmap.length;i+=4)d.bitmap.set([120,135,145,255],i);
 assert.equal(minimalEdit(a,d).pass,false);
});

test('transparent pixels and truncated buffers cannot pass automatic fidelity',()=>{
 const a=photo(),b=photo();b.bitmap[7]=0;
 assert.deepEqual(minimalEdit(a,b),{pass:false,reason:'non_opaque_output'});
 assert.deepEqual(minimalEdit(a,{...b,bitmap:b.bitmap.slice(0,16)}),{pass:false,reason:'invalid_bitmap'});
 assert.equal(minimalEdit(a,photo()).pass,true);
});
