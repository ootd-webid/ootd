import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareUploadVideo,uploadVideoMime,videoUploadLimit} from '../lib/prepare-upload-video';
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
test('stuck encoder aborts without publishing the original',async()=>{
 let aborted=false;
 await assert.rejects(prepareUploadVideo(large,signal=>new Promise<Blob>(()=>{signal.addEventListener('abort',()=>{aborted=true;});}),20),/Video etalase maksimal 5 MB/);
 assert.equal(aborted,true);
});
test('encoder failure and oversized output cannot publish a heavy original',async()=>{
 for(const compress of [async()=>{throw Error('encoder unavailable');},async()=>large]){
  await assert.rejects(prepareUploadVideo(large,compress),/Video etalase maksimal 5 MB/);
 }
});
test('upload accepts MP4 with a leading free box beyond download parser window',async()=>{
 const free=new Uint8Array(8192);const view=new DataView(free.buffer);view.setUint32(0,free.length);free.set([102,114,101,101],4);
 const source=new Blob([free,small],{type:'video/mp4'});
 const result=await prepareUploadVideo(source,async()=>{throw Error('must not encode');});
 assert.equal(result.media,source);
});
test('unsupported type, empty file and oversized source are rejected',async()=>{
 await assert.rejects(prepareUploadVideo(new Blob(['not a video'],{type:'text/plain'}),async()=>small),/maksimal 25 MB/);
 await assert.rejects(prepareUploadVideo(new Blob([],{type:'video/mp4'}),async()=>small),/maksimal 25 MB/);
 const oversized=new Blob([header,new Uint8Array(videoUploadLimit)],{type:'video/mp4'});
 await assert.rejects(prepareUploadVideo(oversized,async()=>small),/maksimal 25 MB/);
});
test('mobile file metadata aliases normalize without accepting unrelated MIME types',()=>{
 assert.equal(uploadVideoMime('Video.MP4',''),'video/mp4');
 assert.equal(uploadVideoMime('clip.webm','application/octet-stream'),'video/webm');
 assert.equal(uploadVideoMime('clip.m4v','video/x-m4v'),'video/mp4');
 assert.equal(uploadVideoMime('clip.mp4','application/mp4'),'video/mp4');
 assert.equal(uploadVideoMime('clip.mp4','text/plain'),'');
 assert.equal(uploadVideoMime('clip.mov','video/quicktime'),'');
});

import {chooseVideoEncoder} from '../lib/video-encoder';
test('MP4 sources can use WebM web derivatives without changing MP4 download requirements',()=>{
 const onlyWebm=(s:string)=>s.startsWith('video/webm');
 assert.match(chooseVideoEncoder(onlyWebm)??'',/^video\/webm/);
 assert.equal(chooseVideoEncoder(onlyWebm,true),undefined);
 assert.match(chooseVideoEncoder(()=>true)??'',/^video\/mp4/);
 assert.match(chooseVideoEncoder(()=>true,false,true)??'',/^video\/webm/);
 assert.equal(chooseVideoEncoder(()=>false),undefined);
});
test('encoder cause is retained and heavy source never published',async()=>{
 await assert.rejects(prepareUploadVideo(large,async()=>{throw Error('Browser tidak mendukung encoder');}),/Browser tidak mendukung encoder/);
 const derivative=new Blob(['webm'],{type:'video/webm'});
 const result=await prepareUploadVideo(large,async()=>derivative);
 assert.equal(result.media,derivative);assert.equal(large.type,'video/mp4');
});
