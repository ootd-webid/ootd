import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareUploadVideo,videoUploadLimit} from '../lib/prepare-upload-video';
const header=Uint8Array.from([0,0,0,24,102,116,121,112,105,115,111,109,0,0,2,0,105,115,111,109,109,112,52,49]);
const small=new Blob([header],{type:'video/mp4'});
const large=new Blob([header,new Uint8Array(6*1024*1024)],{type:'video/mp4'});
test('small video skips the encoder entirely',async()=>{
 const p=await prepareUploadVideo(small,async()=>{throw Error('unexpected encoding');});
 assert.equal(p.media,small);assert.equal(p.fallback,false);
});
test('successful compression uses the lighter output',async()=>{
 const p=await prepareUploadVideo(large,async()=>small);
 assert.equal(p.media,small);assert.equal(p.fallback,false);
});
test('stuck encoder is aborted and the original is used within a bounded time',async()=>{
 let aborted=false;
 const p=await prepareUploadVideo(large,signal=>new Promise<Blob>(()=>{signal.addEventListener('abort',()=>{aborted=true;});}),20);
 assert.equal(p.media,large);assert.equal(p.fallback,true);assert.equal(aborted,true);
});
test('encoder error or oversized output does not block valid source upload',async()=>{
 for(const compress of [async()=>{throw Error('encoder unavailable');},async()=>large]){
  const p=await prepareUploadVideo(large,compress);
  assert.equal(p.media,large);assert.equal(p.fallback,true);
 }
});
test('invalid signature and oversized source are rejected before compression',async()=>{
 await assert.rejects(prepareUploadVideo(new Blob(['not a video'],{type:'video/mp4'}),async()=>small),/Isi file/);
 const oversized=new Blob([header,new Uint8Array(videoUploadLimit)],{type:'video/mp4'});
 await assert.rejects(prepareUploadVideo(oversized,async()=>small),/maksimal 25 MB/);
});
