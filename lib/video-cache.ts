import {videoUploadLimit} from './video-policy';
import {readBoundedBody} from './bounded-body';
import config from '../config/public-project.json';
const cacheName='ootd-public-video-v2';
export const videoLimit=videoUploadLimit;
export const videoCacheBudget=150*1024*1024;
const lifetime=24*60*60*1000;
const pathPattern=/^[a-f0-9-]{36}\/[a-f0-9-]{36}\.(mp4|webm)$/i;
const inFlight=new Map<string,Promise<void>>();
let writes=Promise.resolve();
function serializeWrite(task:()=>Promise<void>){const next=writes.then(task,task);writes=next.catch(()=>{});return next;}

function keyFor(path:string){return new URL('/__ootd_video_cache/'+path,location.origin);}
function validSource(path:string,src:string){try{const u=new URL(src);return pathPattern.test(path)&&u.origin===config.url&&u.protocol==='https:'&&!u.username&&!u.password&&u.pathname==='/storage/v1/object/sign/product-videos/'+path&&!!u.searchParams.get('token');}catch{return false;}}
function fresh(r:Response){const saved=Number(r.headers.get('x-ootd-cached-at'));return saved>0&&Date.now()>=saved&&Date.now()-saved<lifetime&&/^video\/(mp4|webm)(?:;|$)/i.test(r.headers.get('content-type')??'');}
function storageAllowed(){const c=(navigator as Navigator&{connection?:{saveData?:boolean;effectiveType?:string}}).connection;return !c?.saveData&&!/2g/.test(c?.effectiveType??'');}
async function prune(cache:Cache,needed:number){
 const entries: {request:Request;bytes:number;last:number}[]=[];let total=0;
 for(const request of await cache.keys()){
  const response=await cache.match(request);if(!response)continue;
  const bytes=Number(response.headers.get('content-length'));
  if(!fresh(response)||!Number.isFinite(bytes)||bytes<=0||bytes>videoLimit){await cache.delete(request);continue;}
  total+=bytes;entries.push({request,bytes,last:Number(response.headers.get('x-ootd-last-used'))||0});
 }
 entries.sort((a,b)=>a.last-b.last);
 for(const entry of entries){if(total+needed<=videoCacheBudget)break;await cache.delete(entry.request);total-=entry.bytes;}
}
export async function openProductVideo(path:string,sign:()=>Promise<string>){
 if(!pathPattern.test(path))return sign();
 try{
  const cache=await globalThis.caches?.open(cacheName),key=keyFor(path),cached=await cache?.match(key);
  if(cached&&fresh(cached)){
   const type=cached.headers.get('content-type')!;
   const bytes=await readBoundedBody(cached,videoLimit);
   if(bytes){
    const headers=new Headers(cached.headers);headers.set('x-ootd-last-used',String(Date.now()));
    // Do not resurrect an entry evicted by a concurrent save. Refresh LRU at
    // most once per minute and share the same write queue as budget enforcement.
    const last=Number(cached.headers.get('x-ootd-last-used'))||0;
    if(cache&&Date.now()-last>=60000)void serializeWrite(async()=>{
     const latest=await cache.match(key);
     if(!latest||!fresh(latest)||latest.headers.get('x-ootd-cached-at')!==cached.headers.get('x-ootd-cached-at'))return;
     const latestLast=Number(latest.headers.get('x-ootd-last-used'))||0;
     if(Date.now()-latestLast<60000)return;
     await cache.put(key,new Response(bytes,{headers}));
    }).catch(()=>{});
    return URL.createObjectURL(new Blob([bytes],{type}));
   }
  }
  if(cached&&cache)await serializeWrite(async()=>{const latest=await cache.match(key);if(latest&&latest.headers.get('x-ootd-cached-at')===cached.headers.get('x-ootd-cached-at'))await cache.delete(key);});
 }catch{}
 // First playback starts directly from the authorized range-capable URL.
 return sign();
}
export function cacheProductVideo(path:string,src:string):Promise<void>{
 if(!globalThis.caches||!validSource(path,src)||!storageAllowed())return Promise.resolve();
 const active=inFlight.get(path);if(active)return active;
 // Do not compete with playback or another complete-body cache fill when
 // visitors rapidly browse several videos. A later replay can try again.
 if(inFlight.size>0)return Promise.resolve();
 const task=(async()=>{
  const cache=await caches.open(cacheName),key=keyFor(path),cached=await cache.match(key);
  if(cached&&fresh(cached))return;
  const estimate=await navigator.storage?.estimate?.().catch(()=>undefined);
  if(estimate?.quota!==undefined&&estimate.usage!==undefined&&estimate.quota-estimate.usage<videoLimit)return;
  // Reuse HTTP cache when a complete response is available. Otherwise fetch
  // one bounded full body after playback has buffered/finished, never before play.
  const r=await fetch(src,{credentials:'omit',cache:'force-cache',redirect:'error',signal:AbortSignal.timeout(45000)});
  const type=r.headers.get('content-type')??'';
  if(r.status!==200||!/^video\/(mp4|webm)(?:;|$)/i.test(type)){await r.body?.cancel().catch(()=>{});return;}
  const bytes=await readBoundedBody(r,videoLimit);if(!bytes)return;
  const save=async()=>{const latest=await cache.match(key);if(latest&&fresh(latest))return;await prune(cache,bytes.length);await cache.put(key,new Response(bytes,{headers:{'content-type':type,'content-length':String(bytes.length),'x-ootd-cached-at':String(Date.now()),'x-ootd-last-used':String(Date.now())}}));};
  await serializeWrite(save);
 })().catch(()=>{}).finally(()=>{inFlight.delete(path);});
 inFlight.set(path,task);return task;
}
