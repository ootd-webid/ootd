// In-memory decode reuse, not a persistent visibility cache. The URL must
// still be resolved through the existing public photo policy before reuse.
export function createDecodedPhotoPool<T>(
 load:(url:string,lowPriority:boolean)=>Promise<T>,
 now:()=>number=Date.now,
 capacity=8,
 ttl=60000
){
 const ready=new Map<string,{value:T;until:number}>();
 const pending=new Map<string,Promise<T>>();
 let speculative=0;
 function decode(url:string,lowPriority=false):Promise<T>{
  const time=now();
  for(const [key,entry] of ready)if(entry.until<=time||entry.until>time+ttl)ready.delete(key);
  const hit=ready.get(url);
  if(hit){ready.delete(url);ready.set(url,hit);return Promise.resolve(hit.value);}
  const existing=pending.get(url);if(existing)return existing;
  // Only speculative loads are limited; a visible requested slide never waits
  // behind an unrelated prefetch. Foreground and prefetch share exact URLs.
  if(lowPriority&&speculative>=2)return Promise.reject(Error('prefetch_busy'));
  if(lowPriority)speculative++;
  const task=Promise.resolve().then(()=>load(url,lowPriority)).then(value=>{
   ready.delete(url);ready.set(url,{value,until:now()+ttl});
   while(ready.size>capacity)ready.delete(ready.keys().next().value!);
   return value;
  }).finally(()=>{pending.delete(url);if(lowPriority)speculative--;});
  pending.set(url,task);return task;
 }
 return {decode};
}
