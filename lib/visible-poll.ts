// Read-only report polling. No auth caching, mutations or retries of writes.
export type PollRuntime={
 now:()=>number;
 visible:()=>boolean;
 online?:()=>boolean;
 schedule:(fn:()=>void,ms:number)=>()=>void;
 subscribe:(fn:()=>void)=>()=>void;
};
export function visiblePoll(load:()=>Promise<void>,runtime:PollRuntime,interval=60000,onError:()=>void=()=>{}){
 let stopped=false,running=false,lastStart:number|null=null,cancel:()=>void=()=>{};
 const available=()=>runtime.visible()&&runtime.online?.()!==false;
 function arm(){
  cancel();cancel=()=>{};
  if(stopped||running||!available())return;
  const delay=lastStart===null?0:Math.max(0,lastStart+interval-runtime.now());
  cancel=runtime.schedule(()=>{cancel=()=>{};void run();},delay);
 }
 async function run(){
  if(stopped||running||!available())return;
  running=true;lastStart=runtime.now();
  try{await load();}catch{if(!stopped)onError();}finally{running=false;arm();}
 }
 const unsubscribe=runtime.subscribe(arm);
 // Initial visible load is immediate; a hidden or offline document has no timer.
 if(available())void run();
 return ()=>{stopped=true;cancel();unsubscribe();};
}
