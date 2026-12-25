import test from 'node:test';
import assert from 'node:assert/strict';
import {uploadVideoResumable,videoChunkSize} from '../lib/video-resumable';
const project='https://fixture.supabase.co',endpoint='https://fixture.storage.supabase.co/storage/v1/upload/resumable',session=endpoint+'/fixture-session';
const path='00000000-0000-4000-8000-000000000001/00000000-0000-4000-8000-000000000002-video-master';
const file=new Blob([new Uint8Array(videoChunkSize+123)],{type:'video/mp4'});
const base={project,key:'test-public-key',bucket:'ootd-media-masters' as const,path,file,token:async()=> 'fixture-user-jwt',delay:async()=>{}};
test('master upload uses 6 MiB chunks, recovers confirmed offset after network loss, and preserves auth',async()=>{
 let serverOffset=0;const calls:string[]=[],progress:number[]=[];
 await uploadVideoResumable({...base,progress:sent=>progress.push(sent),fetcher:async(input,init)=>{
  const u=String(input),headers=new Headers(init?.headers);calls.push(String(init?.method));
  assert.equal(headers.get('authorization'),'Bearer fixture-user-jwt');assert.equal(init?.redirect,'error');
  assert.equal(headers.get('Tus-Resumable'),'1.0.0');
  if(init?.method==='POST'){assert.equal(u,endpoint);assert.equal(headers.get('Upload-Length'),String(file.size));assert.match(headers.get('Upload-Metadata')??'',/bucketName /);return new Response(null,{status:201,headers:{Location:session}});}
  assert.equal(u,session);
  if(init?.method==='HEAD')return new Response(null,{headers:{'Upload-Offset':String(serverOffset)}});
  assert.equal(headers.get('Upload-Offset'),String(serverOffset));const body=init?.body as ArrayBuffer;assert.equal(body.byteLength,serverOffset===0?videoChunkSize:123);
  serverOffset+=body.byteLength;
  if(serverOffset===videoChunkSize)throw new TypeError('network disconnected after server received chunk');
  return new Response(null,{status:204,headers:{'Upload-Offset':String(serverOffset)}});
 }});
 assert.deepEqual(calls,['POST','PATCH','HEAD','PATCH']);assert.deepEqual(progress,[0,videoChunkSize,file.size]);assert.equal(serverOffset,file.size);
});
test('rejects untrusted upload session host without leaking user authorization',async()=>{
 let n=0;
 await assert.rejects(uploadVideoResumable({...base,fetcher:async()=>{n++;return new Response(null,{status:201,headers:{Location:'https://evil.invalid/storage/v1/upload/resumable/fixture'}});}}),/Lokasi sesi upload tidak valid/);
 assert.equal(n,1);
});
test('no retry on RLS denial and enforce 25 MiB fallback limit',async()=>{
 let n=0;const fetcher:typeof fetch=async()=>{n++;return new Response(null,{status:403});};
 await assert.rejects(uploadVideoResumable({...base,fetcher}),/izin upload tidak valid/);assert.equal(n,1);
 await assert.rejects(uploadVideoResumable({...base,bucket:'product-videos',file:new Blob([new Uint8Array(25*1024*1024+1)],{type:'video/mp4'}),path:path.replace('-video-master','.mp4'),fetcher}),/tidak valid/);assert.equal(n,1);
});
test('final lost response resolves only when exact object is confirmed',async()=>{
 let confirmed=0;
 await uploadVideoResumable({...base,file:new Blob(['video'],{type:'video/mp4'}),confirmed:async()=>{confirmed++;return true;},fetcher:async(_input,init)=>{
  if(init?.method==='POST')return new Response(null,{status:201,headers:{Location:session}});
  if(init?.method==='HEAD')return new Response(null,{status:404});
  throw new TypeError('lost last response');
 }});
 assert.equal(confirmed,1);
});
test('bounded network retry does not report success when no bytes were received',async()=>{
 let patches=0;const retries:number[]=[];
 await assert.rejects(uploadVideoResumable({...base,retrying:sent=>retries.push(sent),fetcher:async(_input,init)=>{
  if(init?.method==='POST')return new Response(null,{status:201,headers:{Location:session}});
  if(init?.method==='HEAD')return new Response(null,{headers:{'Upload-Offset':'0'}});
  patches++;throw new TypeError('offline');
 }}),/Koneksi upload video terputus/);assert.equal(patches,3);assert.deepEqual(retries,[0,0]);
});
