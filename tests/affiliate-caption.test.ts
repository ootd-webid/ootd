import test from 'node:test';import assert from 'node:assert/strict';
import {formatCaption} from '../supabase/functions/ootd-caption/format';
import {zipFiles} from '../admin-client/download-photos';
const required=['#OOTD','#FashionIndonesia','#Gamis','#BusanaMuslim'];
test('caption always uses canonical niche and product tags and disclosure',()=>{
 const r=formatCaption('shopee',{caption:'Gamis motif bunga untuk inspirasi outfit harian.',hashtags:['#gamis','#OOTD','#gamis']},required);assert.ok(r.text.length<=150);assert.equal(r.text.match(/#/g)?.length,5);assert.match(r.text,/#OOTD #FashionIndonesia #Gamis #BusanaMuslim #afiliasi$/);
 assert.ok(formatCaption('shopee',{caption:'A'.repeat(150)},required).text.length<=150);
 assert.equal(formatCaption('instagram',{caption:'Gamis #FYP #OOTD',hashtags:['#FYP']},required).text,'Gamis\n\n'+required.join(' ')+' #afiliasi');
 assert.equal(formatCaption('facebook',{caption:'Gamis cantik!'},required).fingerprint,formatCaption('tiktok',{caption:'GAMIS cantik'},required).fingerprint);
 assert.throws(()=>formatCaption('tiktok',{caption:'Cek https://contoh.id'},required));
});
test('comment hashtag set has an order-independent fingerprint and keeps niche',()=>{
 const tags=['#a','#b','#c','#d'];const r=formatCaption('comment',{hashtags:tags},required);assert.equal(r.fingerprint,formatCaption('comment',{hashtags:[...tags].reverse()},required).fingerprint);assert.ok(r.text.startsWith(required.join(' ')));assert.equal(formatCaption('comment',{hashtags:['#OOTD','#fyp','#afiliasi']},required).text,required.join(' '));
});
test('multiple downloads use a ZIP with valid file and central directory signatures',async()=>{
 const zip=zipFiles([{name:'foto-1.jpg',data:new Uint8Array([1,2,3])},{name:'foto-2.jpg',data:new Uint8Array([4,5])}]);const b=new DataView(await zip.arrayBuffer());assert.equal(b.getUint32(0,true),0x04034b50);assert.equal(b.getUint32(b.byteLength-22,true),0x06054b50);assert.equal(b.getUint16(b.byteLength-12,true),2);
});
