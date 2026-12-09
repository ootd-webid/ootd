import {videoRenditionLimit} from './video-policy';
import {readBoundedBody} from './bounded-body';
const cacheName='ootd-public-video-v1';
export const videoLimit=videoRenditionLimit;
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
 // A cache miss must not wait for a HEAD request and a full video download.
 // Let the browser stream/range-fetch the authorized URL directly.
 return sign();
}
