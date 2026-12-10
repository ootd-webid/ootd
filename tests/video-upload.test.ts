import test from 'node:test';
import assert from 'node:assert/strict';
import {UploadFailure,videoChunkSize} from '../lib/video-resumable';
import {reliableVideoUpload,storageVideoError,VideoTransferError,type TransferProgress} from '../lib/video-upload';
const file=new Blob(['video'],{type:'video/mp4'});
const base={project:'https://fixture.supabase.co',key:'public-key',bucket:'ootd-media-masters' as const,path:'00000000-0000-4000-8000-000000000001/00000000-0000-4000-8000-000000000002-video-master',file,token:async()=> 'session',confirmed:async()=>false,progress:(_p:TransferProgress)=>{}};
const delay=async()=>{};
test('small videos use standard upload without touching broken resumable path',async()=>{
 const progress:TransferProgress[]=[];let calls=0;
 await reliableVideoUpload({...base,confirmed:async()=>true,progress:p=>progress.push(p)},{standard:async o=>{calls++;o.progress({sent:2,total:5,status:'uploading'});},resumable:async()=>{throw Error('must not use TUS');},delay});
 assert.equal(calls,1);assert.ok(progress.some(p=>p.sent===2));assert.equal(progress.at(-1)?.sent,file.size);
});
test('large Studio videos start in resumable mode and show the acknowledged byte count while retrying',async()=>{
 const large=new Blob([new Uint8Array(videoChunkSize+1)],{type:'video/mp4'});
 const progress:TransferProgress[]=[];
 await reliableVideoUpload({...base,file:large,confirmed:async()=>true,progress:p=>progress.push(p),
  relayUpload:async()=>{assert.fail('relay must not run');},sdkUpload:async()=>{assert.fail('SDK must not run');}
 },{resumable:async o=>{o.retrying?.(videoChunkSize,large.size);},
  standard:async()=>{assert.fail('direct must not run');},delay});
 assert.ok(progress.some(p=>p.status==='retrying'&&p.sent===videoChunkSize));
 assert.equal(progress.at(-1)?.sent,large.size);
});
test('large master falls back to direct upload if the resumable endpoint is unavailable',async()=>{
 const large=new Blob([new Uint8Array(videoChunkSize+1)],{type:'video/mp4'}),calls:string[]=[];
 await reliableVideoUpload({...base,file:large,confirmed:async()=>calls.includes('standard')},{resumable:async()=>{calls.push('tus');throw new UploadFailure(404);},
  standard:async()=>{calls.push('standard');},delay});
 assert.deepEqual(calls,['tus','standard']);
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

test('SDK fallback recovers transient network failure and reports indeterminate transfer honestly',async()=>{
 const progress:TransferProgress[]=[];const calls:string[]=[];
 await reliableVideoUpload({...base,confirmed:async()=>calls.includes('sdk'),sdkUpload:async()=>{calls.push('sdk');},progress:p=>progress.push(p)},{standard:async()=>{calls.push('xhr');throw new VideoTransferError(0,'offline');},resumable:async()=>{throw Error('must not use TUS');},delay});
 assert.deepEqual(calls,['xhr','sdk']);assert.ok(progress.some(p=>p.indeterminate));assert.equal(progress.at(-1)?.sent,file.size);
});
test('legacy HTTP 400 errors classify storage permission, duplicates and MIME accurately',()=>{
 assert.equal(storageVideoError(400,{statusCode:'403',message:'new row violates row-level security policy'}).status,403);
 assert.equal(storageVideoError(400,{message:'Asset Already Exists'}).status,409);
 assert.equal(storageVideoError(400,{message:'mime type video/quicktime is not supported'}).status,415);
 assert.equal(storageVideoError(400,{message:'Invalid request'}).status,400);
});
test('legacy RLS denial cannot trigger an alternate transport',async()=>{
 let alternate=0;
 await assert.rejects(reliableVideoUpload({...base,sdkUpload:async()=>{alternate++;}},{standard:async()=>{throw storageVideoError(400,{message:'new row violates row-level security policy'});},resumable:async()=>{alternate++;},delay}),/Izin upload ditolak/);
 assert.equal(alternate,0);
});

test('Studio relay is a separate fallback after direct body transport failure',async()=>{
 const calls:string[]=[];
 await reliableVideoUpload({...base,confirmed:async()=>calls.includes('relay'),relayUpload:async()=>{calls.push('relay');},sdkUpload:async()=>{throw Error('SDK must not run');}},{standard:async()=>{calls.push('direct');throw new VideoTransferError(0,'offline');},delay});
 assert.deepEqual(calls,['direct','relay']);
});
test('Studio relay cannot bypass denial and stale deployment may use official SDK',async()=>{
 let sdk=0;
 await assert.rejects(reliableVideoUpload({...base,relayUpload:async()=>{throw new VideoTransferError(403,'denied');},sdkUpload:async()=>{sdk++;}},{standard:async()=>{throw new VideoTransferError(0,'offline');},delay}),/denied/);
 assert.equal(sdk,0);
 await reliableVideoUpload({...base,confirmed:async()=>sdk>0,relayUpload:async()=>{throw new VideoTransferError(404,'not deployed');},sdkUpload:async()=>{sdk++;}},{standard:async()=>{throw new VideoTransferError(0,'offline');},delay});
 assert.equal(sdk,1);
});

test('relay without SDK attempts resumable only once',async()=>{
 let attempts=0;
 await assert.rejects(reliableVideoUpload({...base,relayUpload:async()=>{throw new VideoTransferError(0,'offline');}},{standard:async()=>{throw new VideoTransferError(0,'offline');},resumable:async()=>{attempts++;throw new VideoTransferError(0,'offline');},delay}),/offline/);
 assert.equal(attempts,1);
});

test('acknowledged upload waits for matching storage metadata without retransmitting',async()=>{
 let transfers=0,checks=0;const progress:TransferProgress[]=[];
 await reliableVideoUpload({...base,confirmed:async()=>++checks===3,progress:p=>progress.push(p)},{standard:async()=>{transfers++;},resumable:async()=>{assert.fail('must not retransmit');},delay});
 assert.equal(transfers,1);assert.equal(checks,3);assert.equal(progress.at(-1)?.detail,'Storage mengonfirmasi file');
});
test('acknowledged but unconfirmed object fails closed; no alternate transport or false confirmation',async()=>{
 let transfers=0,checks=0;const progress:TransferProgress[]=[];
 await assert.rejects(reliableVideoUpload({...base,confirmed:async()=>{checks++;return false;},progress:p=>progress.push(p),sdkUpload:async()=>{assert.fail('must not retransmit');}},{standard:async()=>{transfers++;},delay}),/objek belum terkonfirmasi/);
 assert.equal(transfers,1);assert.equal(checks,3);assert.ok(!progress.some(p=>p.detail==='Storage mengonfirmasi file'));
});
