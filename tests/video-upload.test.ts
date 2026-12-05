import test from 'node:test';
import assert from 'node:assert/strict';
import {reliableVideoUpload,VideoTransferError,type TransferProgress} from '../lib/video-upload';
const file=new Blob(['video'],{type:'video/mp4'});
const base={project:'https://fixture.supabase.co',key:'public-key',bucket:'ootd-media-masters' as const,path:'00000000-0000-4000-8000-000000000001/00000000-0000-4000-8000-000000000002-video-master',file,token:async()=> 'session',confirmed:async()=>false,progress:(_p:TransferProgress)=>{}};
const delay=async()=>{};
test('small videos use standard upload without touching broken resumable path',async()=>{
 const progress:TransferProgress[]=[];let calls=0;
 await reliableVideoUpload({...base,progress:p=>progress.push(p)},{standard:async o=>{calls++;o.progress({sent:2,total:5,status:'uploading'});},resumable:async()=>{throw Error('must not use TUS');},delay});
 assert.equal(calls,1);assert.ok(progress.some(p=>p.sent===2));assert.equal(progress.at(-1)?.sent,file.size);
});
test('large master falls back to resumable transfer after standard fails',async()=>{
 const large=new Blob([new Uint8Array(7*1024*1024)],{type:'video/mp4'}),calls:string[]=[],progress:TransferProgress[]=[];
 await reliableVideoUpload({...base,file:large,progress:p=>progress.push(p)},{resumable:async()=>{calls.push('tus');},standard:async()=>{calls.push('standard');throw Error('network');},delay});
 assert.deepEqual(calls,['standard','tus']);assert.ok(progress.some(p=>p.status==='retrying'));
});
test('lost response does not upload duplicate when object exists',async()=>{
 let calls=0;
 await reliableVideoUpload({...base,confirmed:async()=>true},{standard:async()=>{calls++;throw new VideoTransferError(0,'offline');},delay});
 assert.equal(calls,1);
});
test('permission failure does not retry or bypass access policies',async()=>{
 let calls=0;
 await assert.rejects(reliableVideoUpload(base,{standard:async()=>{calls++;throw new VideoTransferError(403,'denied');},resumable:async()=>{calls++;},delay}),/denied/);
 assert.equal(calls,1);
});
test('all failed attempts remain failures, not 100% success',async()=>{
 const progress:TransferProgress[]=[];let calls=0;
 await assert.rejects(reliableVideoUpload({...base,progress:p=>progress.push(p)},{standard:async()=>{calls++;throw new VideoTransferError(0,'offline');},resumable:async()=>{calls++;throw Error('offline');},delay}),/offline/);
 assert.equal(calls,3);assert.equal(progress.at(-1)?.sent,0);
});
