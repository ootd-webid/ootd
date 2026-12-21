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

/** Text-only background route using only owner-confirmed free Gemini keys. */
export function isAutomationGeminiText(endpoint:string,payload:unknown){
 if(!/^https:\/\/generativelanguage\.googleapis\.com\/v1beta\/models\/gemini-(?:3\.1|2\.5)-flash-lite:generateContent$/.test(endpoint)||!payload||typeof payload!=='object')return false;
 const task=payload as {tools?:unknown[];contents?:{parts?:{text?:unknown;inlineData?:unknown}[]}[];generationConfig?:{responseMimeType?:string}};
 return !task.tools?.length&&task.generationConfig?.responseMimeType==='application/json'&&Array.isArray(task.contents)&&task.contents.length>0&&task.contents.every(c=>Array.isArray(c.parts)&&c.parts.length>0&&c.parts.every(p=>typeof p.text==='string'&&!p.inlineData));
}
export async function automationGeminiResponse(args:Omit<Parameters<typeof plannerGeminiRequest>[0],'kind'>):Promise<Response>{
 const headers={'Content-Type':'application/json','x-ootd-ai-provider':'gemini'};
 if(!isAutomationGeminiText(args.endpoint,args.payload))return new Response(null,{status:422,headers});
 const result=await plannerGeminiRequest({...args,kind:'text'});
 if(!result.ok)return new Response(null,{status:result.reason==='quota'?429:503,headers});
 const body=result.body as {promptFeedback?:{blockReason?:string};candidates?:{finishReason?:string;content?:{parts?:{text?:string;thought?:boolean}[]}}[]};
 const candidate=body?.candidates?.[0];
 if(body?.promptFeedback?.blockReason||!candidate||candidate.finishReason!=='STOP')return new Response(null,{status:422,headers});
 try{
  const raw=candidate.content?.parts?.filter(p=>!p.thought).map(p=>p.text??'').join('')??'';
  const parsed=JSON.parse(raw.trim().replace(/^\x60\x60\x60(?:json)?\s*/i,'').replace(/\s*\x60\x60\x60$/,''));
  if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))throw Error('invalid JSON');
 }catch{return new Response(null,{status:422,headers});}
 return new Response(JSON.stringify(body),{status:200,headers});
}
