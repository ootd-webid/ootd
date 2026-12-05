import test from 'node:test';
import assert from 'node:assert/strict';
import {studioVideoUpload} from '../cloudflare/studio-video-upload';
const origin='https://studio.ootd.web.id',path='/api/studio/video-upload/ootd-media-masters/00000000-0000-4000-8000-000000000001/00000000-0000-4000-8000-000000000002-video-master',auth='Bearer abc.def.ghi',bytes=Uint8Array.from([1,2,3,4,5]);
const req=(headers:Record<string,string>={},url=origin+path)=>new Request(url,{method:'POST',headers:{origin,authorization:auth,'content-type':'video/mp4',...headers},body:bytes});
test('relay verifies Studio access and forwards exact bytes using only original user JWT',async()=>{
 let calls=0;
 const fetcher:typeof fetch=async(input,init)=>{
  calls++;const u=new URL(String(input));assert.equal(u.hostname,'iwpnvfoyjxhgaiegnaza.supabase.co');const h=new Headers(init?.headers);
  assert.equal(h.get('authorization'),auth);assert.match(h.get('apikey')??'',/^sb_publishable_/);assert.equal(init?.redirect,'manual');
  if(calls===1){assert.equal(u.pathname,'/rest/v1/rpc/ootd_studio_access');return Response.json(true);}
  assert.equal(u.pathname,path.replace('/api/studio/video-upload/','/storage/v1/object/'));assert.equal(h.get('x-upsert'),'false');assert.equal(h.get('content-type'),'video/mp4');assert.deepEqual(init?.body,bytes);return Response.json({Key:'stored'});
 };
 assert.equal((await studioVideoUpload(req(),fetcher)).status,200);assert.equal(calls,2);
});
test('invalid origin, path, token, type and size cannot trigger upstream calls',async()=>{
 const fail:typeof fetch=async()=>{throw Error('unexpected upstream');};
 assert.equal((await studioVideoUpload(req({origin:'https://untrusted.invalid'}),fail)).status,403);
 assert.equal((await studioVideoUpload(req({authorization:''}),fail)).status,401);
 assert.equal((await studioVideoUpload(req({'content-type':'text/plain'}),fail)).status,415);
 assert.equal((await studioVideoUpload(req({'content-length':String(25*1024*1024+1)}),fail)).status,413);
 assert.equal((await studioVideoUpload(req({},origin+path.replace('ootd-media-masters','fashion-images')),fail)).status,404);
 assert.equal((await studioVideoUpload(req({},'https://ootd.web.id'+path),fail)).status,404);
});
test('membership denial and storage RLS denial fail closed',async()=>{
 let calls=0;
 const denied:typeof fetch=async()=>{calls++;return Response.json(false);};
 assert.equal((await studioVideoUpload(req(),denied)).status,403);assert.equal(calls,1);
 calls=0;
 const rls:typeof fetch=async()=>++calls===1?Response.json(true):Response.json({message:'new row violates row-level security policy'},{status:400});
 assert.equal((await studioVideoUpload(req(),rls)).status,403);assert.equal(calls,2);
});
