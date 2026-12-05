import test from 'node:test';
import assert from 'node:assert/strict';
import {isMp4Download,mp4Download} from '../lib/mp4-download';
const header=Uint8Array.from([0,0,0,24,102,116,121,112,105,115,111,109,0,0,2,0,105,115,111,109,109,112,52,49]);
const mp4=new Blob([header,'fixture payload'],{type:'video/mp4'});
const webm=new Blob([Uint8Array.from([0x1a,0x45,0xdf,0xa3]),'fixture payload'],{type:'video/webm'});
test('valid MP4 header preserves original bytes without conversion',async()=>{
 assert.equal(await isMp4Download(mp4),true);
 const r=await mp4Download(mp4,async()=>{throw Error('must not convert');});
 assert.equal(r.blob,mp4);assert.equal(r.converted,false);
});
test('WebM is converted and cannot just be renamed',async()=>{
 const r=await mp4Download(webm,async source=>{assert.equal(source,webm);return mp4;});
 assert.equal(r.converted,true);assert.equal(r.blob,mp4);
 const mislabeled=new Blob([webm],{type:'video/mp4'});
 assert.equal(await isMp4Download(mislabeled),false);
 await assert.rejects(mp4Download(webm,async()=>mislabeled),/bukan MP4/);
});
test('when encoder fails only a verified MP4 fallback is permitted',async()=>{
 const unavailable=async()=>{throw Error('Encoder unavailable');};
 const r=await mp4Download(webm,unavailable,async()=>mp4);
 assert.equal(r.fallback,true);assert.equal(r.blob,mp4);
 await assert.rejects(mp4Download(webm,unavailable,async()=>webm),/Encoder unavailable/);
});

test('valid MP4 with leading free box remains a byte-identical download',async()=>{
 const free=new Uint8Array(8192);new DataView(free.buffer).setUint32(0,free.length);free.set([102,114,101,101],4);
 const source=new Blob([free,mp4],{type:'video/mp4'});
 assert.equal(await isMp4Download(source),true);
 const result=await mp4Download(source,async()=>{throw Error('must preserve original');});
 assert.equal(result.blob,source);
});
