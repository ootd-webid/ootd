import {visiblePoll} from '../lib/visible-poll';
export function pollReport(load:()=>Promise<void>,interval=60000){
 return visiblePoll(load,{
  now:Date.now,
  visible:()=>document.visibilityState==='visible',
  schedule:(fn,ms)=>{const id=window.setTimeout(fn,ms);return()=>window.clearTimeout(id);},
  subscribe:fn=>{document.addEventListener('visibilitychange',fn);return()=>document.removeEventListener('visibilitychange',fn);}
 },interval);
}
