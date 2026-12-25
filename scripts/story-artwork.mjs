import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';

const origin='https://iwpnvfoyjxhgaiegnaza.supabase.co';
const endpoint=origin+'/functions/v1/ootd-social-media';
const max=2*1024*1024,videoMax=12*1024*1024;
const uuid=s=>typeof s==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(s);

async function token(){const u=new URL(process.env.ACTIONS_ID_TOKEN_REQUEST_URL??'');u.searchParams.set('audience','ootd-social-media-renditions-v1');const r=await fetch(u,{headers:{Authorization:'Bearer '+process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN},signal:AbortSignal.timeout(10000),redirect:'error'});if(!r.ok)throw Error('story_oidc_failed');const v=(await r.json()).value;if(typeof v!=='string')throw Error('story_oidc_failed');return v;}
async function call(action,headers={},body){const r=await fetch(endpoint,{method:'POST',headers:{Authorization:'Bearer '+await token(),'x-ootd-media-action':action,...headers},body,signal:AbortSignal.timeout(30000),redirect:'error'});if(!r.ok)throw Error('story_http_'+r.status);return await r.json();}
async function source(job){
 const video=job.kind==='video',limit=video?videoMax:max,mime=video?'video/mp4':'image/jpeg';
 const url=new URL(job.url);if(url.origin!==origin||url.username||url.password||(video?!/^\/storage\/v1\/object\/sign\/ootd-social-media\/[a-f0-9-]{36}\/[a-f0-9-]{36}\.mp4$/.test(url.pathname):!new RegExp('^/storage/v1/object/sign/ootd-instagram-editorial/'+job.id+'(?:/[a-f0-9-]{36})?\\.jpg$').test(url.pathname)))throw Error('story_source_invalid');
 const r=await fetch(url,{signal:AbortSignal.timeout(30000),redirect:'error'});if(!r.ok||!r.body||(r.headers.get('content-type')??'').split(';')[0]!==mime)throw Error('story_source_invalid');
 const reader=r.body.getReader(),parts=[];let total=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>limit){await reader.cancel();throw Error('story_source_limit');}parts.push(value);}}finally{reader.releaseLock();}
 return Buffer.concat(parts);
}

export async function copyStoryMedia(job,download=source,upload=call){
 if(!uuid(job.id)||!uuid(job.lease)||!['photo','video'].includes(job.kind))throw Error('story_job_invalid');
 const data=await download(job);
 const mime=job.kind==='video'?'video/mp4':'image/jpeg';
 await upload('story-upload',{
  'x-ootd-media-job':job.id,'x-ootd-media-lease':job.lease,
  'Content-Type':mime,'Content-Length':String(data.length)
 },data);
}

async function run(){
 let ready=0,failed=0;
 try{const {removed}=await call('story-cleanup');console.log('Expired Story assets removed: '+removed);}
 catch{failed++;console.log('Story cleanup deferred; continuing media preparation.');}
 for(let i=0;i<24;i++){
  const {job}=await call('story-claim');
  if(!job)break;
  try{await copyStoryMedia(job);ready++;}
  catch{failed++;console.log('Story media copy deferred; lease recovery retained.');}
 }
 console.log('Story media copied: '+ready+'; deferred: '+failed);
 if(failed)throw Error('story_batch_deferred');
}

async function selfTest(){
 const id='00000000-0000-4000-8000-000000000001';
 for(const [kind,mime] of [['photo','image/jpeg'],['video','video/mp4']]){
  const original=Buffer.from([1,7,11,3]);
  await copyStoryMedia({id,lease:id,kind},async()=>original,async(action,headers,data)=>{
   assert.equal(action,'story-upload');
   assert.equal(headers['Content-Type'],mime);
   assert.equal(data,original);
  });
 }
 console.log('Story source media copy self-test passed.');
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const task=process.argv.includes('--self-test')?selfTest():run();
 task.catch(e=>{
  const reason=String(e?.message).match(/^story_[a-z0-9_]{1,60}$/)?.[0]??'story_worker_failed';
  console.error('Story worker stopped: '+reason);
  process.exitCode=1;
 });
}
