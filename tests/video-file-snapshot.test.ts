import test from 'node:test';
import assert from 'node:assert/strict';
import {snapshotVideoFile,maxVideoBytes} from '../lib/video-file-snapshot';
test('materializes original video before device file becomes inaccessible',async()=>{
 const bytes=Uint8Array.from([1,2,3,4,5]),source=new Blob([bytes],{type:'video/mp4'});
 let reads=0;Object.defineProperty(source,'arrayBuffer',{value:async()=>{if(++reads!==1)throw new DOMException('Device unavailable','NotReadableError');return bytes.buffer;}});
 const original=await snapshotVideoFile(source,'video/mp4');
 assert.notEqual(original,source);assert.equal(original.type,'video/mp4');assert.deepEqual(new Uint8Array(await original.arrayBuffer()),bytes);
 assert.deepEqual(new Uint8Array(await original.slice(1).arrayBuffer()),bytes.slice(1));assert.equal(reads,1);
});
test('unreadable source is a device error, not network failure',async()=>{
 const source=new Blob(['video'],{type:'video/mp4'});
 Object.defineProperty(source,'arrayBuffer',{value:async()=>{throw new DOMException('Not readable','NotReadableError');}});
 await assert.rejects(snapshotVideoFile(source,'video/mp4'),/Isi video tidak dapat dibaca dari perangkat/);
});
test('empty and oversized files are rejected before reading',async()=>{
 const source=new Blob([new Uint8Array(maxVideoBytes+1)],{type:'video/mp4'});
 Object.defineProperty(source,'arrayBuffer',{value:async()=>{throw Error('must not read');}});
 await assert.rejects(snapshotVideoFile(source,'video/mp4'),/maksimal 25 MB/);
 await assert.rejects(snapshotVideoFile(new Blob([]),'video/mp4'),/maksimal 25 MB/);
});
