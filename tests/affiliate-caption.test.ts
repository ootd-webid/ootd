import test from 'node:test';import assert from 'node:assert/strict';
import {formatCaption} from '../supabase/functions/ootd-caption/format';
import {zipFiles} from '../admin-client/download-photos';
test('platform caption limits include disclosure and all hashtags',()=>{
 const r=formatCaption('shopee',{caption:'Gamis motif bunga untuk inspirasi outfit harian.',hashtags:['#gamis','#OOTD','#gamis']});assert.ok(r.text.length<=150);assert.equal(r.text.match(/#/g)?.length,3);assert.match(r.text,/#afiliasi$/);
 assert.throws(()=>formatCaption('shopee',{caption:'A'.repeat(150),hashtags:['#gamis']}));
 assert.throws(()=>formatCaption('instagram',{caption:'Gamis',hashtags:['#a','#b','#c','#d','#e']}));
 assert.equal(formatCaption('facebook',{caption:'Gamis cantik!',hashtags:['#gamis']}).fingerprint,formatCaption('tiktok',{caption:'GAMIS cantik',hashtags:['#fashion']}).fingerprint);
 assert.throws(()=>formatCaption('tiktok',{caption:'Cek https://contoh.id',hashtags:['#fashion']}));
});
test('comment hashtag set has an order-independent fingerprint',()=>{
 const tags=['#a','#b','#c','#d','#e'];assert.equal(formatCaption('comment',{hashtags:tags}).fingerprint,formatCaption('comment',{hashtags:[...tags].reverse()}).fingerprint);
});
test('multiple downloads use a ZIP with valid file and central directory signatures',async()=>{
 const zip=zipFiles([{name:'foto-1.jpg',data:new Uint8Array([1,2,3])},{name:'foto-2.jpg',data:new Uint8Array([4,5])}]);const b=new DataView(await zip.arrayBuffer());assert.equal(b.getUint32(0,true),0x04034b50);assert.equal(b.getUint32(b.byteLength-22,true),0x06054b50);assert.equal(b.getUint16(b.byteLength-12,true),2);
});
