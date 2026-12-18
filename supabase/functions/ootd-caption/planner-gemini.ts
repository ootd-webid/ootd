// Only the two owner-confirmed free-tier secrets. Do not fall back to any other account.
export function plannerGeminiKeys(read:(name:string)=>string){
 const aliases=[['GEMINI API KEY HH123','GEMINI_API_KEY_HH123'],['GEMINI API KEY YABINTA','GEMINI_API_KEY_YABINTA']];
 return [...new Set(aliases.map(names=>names.map(name=>{try{return read(name).trim();}catch{return '';}}).find(Boolean)||'').filter(Boolean))];
}
export async function plannerGeminiRequest(args:{keys:string[];variant:number;kind:'text'|'audio';endpoint:string;payload:unknown;take:()=>Promise<boolean>;fetcher:typeof fetch}):Promise<{ok:true;body:unknown}|{ok:false;reason:'missing'|'quota'|'unavailable'}>{
 if(!args.keys.length)return {ok:false,reason:'missing'};
 const start=(args.variant+(args.kind==='audio'?1:0))%args.keys.length;
 const keys=[...args.keys.slice(start),...args.keys.slice(0,start)];
 // At most one attempt per configured key; avoid replay after timeout or ambiguous success.
 for(const key of keys){
  if(!await args.take())return {ok:false,reason:'quota'};
  try{
   const response=await args.fetcher(args.endpoint,{method:'POST',headers:{'x-goog-api-key':key,'Content-Type':'application/json'},body:JSON.stringify(args.payload),signal:AbortSignal.timeout(args.kind==='audio'?45000:18000),redirect:'error'});
   if(response.ok)return {ok:true,body:await response.json()};
   await response.body?.cancel().catch(()=>{});
   if(response.status===429||response.status===401||response.status===403)continue;
   return {ok:false,reason:'unavailable'};
  }catch{return {ok:false,reason:'unavailable'};}
 }
 return {ok:false,reason:'quota'};
}
