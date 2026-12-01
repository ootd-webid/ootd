import {readBoundedBody} from './bounded-body';
const cacheName='ootd-public-video-v1';
export const videoLimit=5*1024*1024;
const lifetime=24*60*60*1000;

export async function openProductVideo(path:string,sign:()=>Promise<string>){
 const key=new URL('/__ootd_video_cache/'+path,location.origin);
 let cache:Cache|undefined;
 try{
  cache=await globalThis.caches?.open(cacheName);
  const cached=await cache?.match(key);
  if(cached){
   const saved=Number(cached.headers.get('x-ootd-cached-at')),type=cached.headers.get('content-type')??'';
   if(saved>0&&Date.now()>=saved&&Date.now()-saved<lifetime&&type.startsWith('video/')){
    const bytes=await readBoundedBody(cached,videoLimit);if(bytes)return URL.createObjectURL(new Blob([bytes],{type}));
   }
  }
  if(cached)await cache?.delete(key);
 }catch{cache=undefined;}
 const url=await sign();
 if(url&&cache){
  try{const blob=await storeVideo(cache,key,url);if(blob)return URL.createObjectURL(blob);}catch{}
 }
 return url;
}
async function storeVideo(cache:Cache,key:URL,url:string){
 const headers=await fetch(url,{method:'HEAD',signal:AbortSignal.timeout(2000)});
 const size=Number(headers.headers.get('content-length'));
 if(!headers.ok||!Number.isFinite(size)||size<1||size>videoLimit)return;
 const response=await fetch(url,{signal:AbortSignal.timeout(4000)});
 const type=response.headers.get('content-type')??'';
 if(!response.ok||!type.startsWith('video/')){await response.body?.cancel().catch(()=>{});return;}
 const bytes=await readBoundedBody(response,videoLimit);if(!bytes)return;
 const blob=new Blob([bytes],{type});
 const keys=await cache.keys();
 for(const old of keys.slice(0,Math.max(0,keys.length-3)))await cache.delete(old);
 await cache.put(key,new Response(blob,{headers:{'Content-Type':blob.type,'x-ootd-cached-at':String(Date.now())}})).catch(()=>{});
 return blob;
}
