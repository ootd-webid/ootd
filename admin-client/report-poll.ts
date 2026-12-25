import {visiblePoll} from '../lib/visible-poll';
export function pollReport(load:()=>Promise<void>,interval=60000){
 return visiblePoll(load,{
  now:Date.now,
  visible:()=>document.visibilityState==='visible',
  online:()=>navigator.onLine!==false,
  schedule:(fn,ms)=>{const id=window.setTimeout(fn,ms);return()=>window.clearTimeout(id);},
  subscribe:fn=>{document.addEventListener('visibilitychange',fn);window.addEventListener('online',fn);window.addEventListener('offline',fn);return()=>{document.removeEventListener('visibilitychange',fn);window.removeEventListener('online',fn);window.removeEventListener('offline',fn);};}
 },interval);
}
