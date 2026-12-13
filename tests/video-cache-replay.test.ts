import test from 'node:test';
import assert from 'node:assert/strict';
import {openProductVideo,cacheProductVideo} from '../lib/video-cache';
import config from '../config/public-project.json';

test('fresh replay avoids network and redundant full-body cache rewrites',async()=>{
 const path='11111111-1111-4111-8111-111111111111/22222222-2222-4222-8222-222222222222.webm';
 const origin='https://ootd.web.id',key=origin+'/__ootd_video_cache/'+path;
 const saved=Date.now(),entries=new Map<string,Response>();
 const response=(at:number,last:number)=>new Response(new Uint8Array([1,2,3]),{headers:{'content-type':'video/webm','content-length':'3','x-ootd-cached-at':String(at),'x-ootd-last-used':String(last)}});
 entries.set(key,response(saved,saved));
 let puts=0,signs=0;
 const cache={match:async(k:URL)=>entries.get(String(k))?.clone(),put:async(k:URL,r:Response)=>{puts++;entries.set(String(k),r.clone());},delete:async(k:URL)=>entries.delete(String(k))};
 const originalCaches=Object.getOwnPropertyDescriptor(globalThis,'caches'),originalLocation=Object.getOwnPropertyDescriptor(globalThis,'location'),originalNavigator=Object.getOwnPropertyDescriptor(globalThis,'navigator');
 Object.defineProperty(globalThis,'caches',{configurable:true,value:{open:async()=>cache}});
 Object.defineProperty(globalThis,'location',{configurable:true,value:{origin}});
 Object.defineProperty(globalThis,'navigator',{configurable:true,value:{connection:{saveData:true}}});
 const signed=config.url+'/storage/v1/object/sign/product-videos/'+path+'?token=fixture';
 const sign=async()=>{signs++;return signed;};
 try{
  for(let i=0;i<3;i++){const url=await openProductVideo(path,sign);assert.ok(url.startsWith('blob:'));URL.revokeObjectURL(url);}
  assert.equal(signs,0);assert.equal(puts,0,'recent cache reads must not rewrite video bytes');
  await cacheProductVideo(path,signed);assert.equal(puts,0,'save-data disables background cache fill');
  entries.set(key,response(saved-25*3600000,saved-25*3600000));
  assert.equal(await openProductVideo(path,sign),signed);assert.equal(signs,1);assert.equal(entries.has(key),false);
 }finally{
  for(const [name,descriptor] of [['caches',originalCaches],['location',originalLocation],['navigator',originalNavigator]] as const){
   if(descriptor)Object.defineProperty(globalThis,name,descriptor);else Reflect.deleteProperty(globalThis,name);
  }
 }
});
