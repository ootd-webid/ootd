import {test} from 'node:test';
import assert from 'node:assert/strict';
import {photoKind,photoSize,gallerySlot,snapshotPhoto,maxBytes} from '../admin-client/photo';
test('gallery accepts supported raster signatures only',()=>{assert.equal(photoKind(Uint8Array.from([255,216,255,0,0,0,0,0,0,0,0,0])),'jpeg');assert.equal(photoKind(Uint8Array.from([137,80,78,71,13,10,26,10,0,0,0,0])),'png');assert.equal(photoKind(new TextEncoder().encode('RIFF0000WEBP')),'webp');assert.equal(photoKind(new TextEncoder().encode('<svg>bad</svg>')),null);});
test('photo geometry preserves ratio and never enlarges',()=>{assert.deepEqual(photoSize(1200,1800,360),{width:360,height:540});assert.deepEqual(photoSize(100,200,360),{width:100,height:200});assert.throws(()=>photoSize(10000,10000,360));assert.throws(()=>photoSize(0,100,360));});
test('gallery chooses a free slot and limits to sixty',()=>{assert.equal(gallerySlot([0,2]),1);assert.equal(gallerySlot(Array.from({length:59},(_,i)=>i)),59);assert.equal(gallerySlot(Array.from({length:60},(_,i)=>i)),undefined);});

const jpegBytes=Uint8Array.from([255,216,255,0,0,0,0,0,0,0,0,0]);
test('mobile photo picker normalizes missing and generic MIME after signature validation',async()=>{
 for(const type of ['', 'application/octet-stream','image/jpg','image/jpeg']){
  const original=new Blob([jpegBytes],{type});
  const copy=await snapshotPhoto(original);
  assert.notEqual(copy,original);
  assert.equal(copy.type,'image/jpeg');
  assert.deepEqual(new Uint8Array(await copy.arrayBuffer()),jpegBytes);
 }
});
test('photo snapshot rejects mismatched, oversized, and unreadable files',async()=>{
 await assert.rejects(snapshotPhoto(new Blob([jpegBytes],{type:'image/png'})),/Format foto/);
 await assert.rejects(snapshotPhoto(new Blob(['not an image'])),/valid/);
 await assert.rejects(snapshotPhoto(new Blob([new Uint8Array(maxBytes+1)])),/5 MB/);
 const inaccessible=new Blob([jpegBytes]);
 inaccessible.arrayBuffer=async()=>{throw Error('provider revoked');};
 await assert.rejects(snapshotPhoto(inaccessible),/tidak dapat dibaca/);
});
