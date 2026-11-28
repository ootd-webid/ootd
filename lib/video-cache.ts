const cacheName='ootd-public-video-v1';
export const videoLimit=5*1024*1024;
const lifetime=24*60*60*1000;

export async function openProductVideo(path:string,sign:()=>Promise<string>){
 const key=new URL('/__ootd_video_cache/'+path,location.origin);
 let cache:Cache|undefined;
 try{
  cache=await globalThis.caches?.open(cacheName);
  const cached=await cache?.match(key);
  if(cached && Date.now()-Number(cached.headers.get('x-ootd-cached-at'))<lifetime){
   return URL.createObjectURL(await cached.blob());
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
 if(!headers.ok||size<1||size>videoLimit)return;
 const response=await fetch(url,{signal:AbortSignal.timeout(4000)});
 if(!response.ok)return;
 const blob=await response.blob();
 if(blob.size>videoLimit||!blob.type.startsWith('video/'))return;
 const keys=await cache.keys();
 for(const old of keys.slice(0,Math.max(0,keys.length-3)))await cache.delete(old);
 await cache.put(key,new Response(blob,{headers:{'Content-Type':blob.type,'x-ootd-cached-at':String(Date.now())}})).catch(()=>{});
 return blob;
}
