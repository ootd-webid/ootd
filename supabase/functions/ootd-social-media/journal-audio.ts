import type {SupabaseClient} from 'npm:@supabase/supabase-js@2.89.0';
const model='gemini-3.8-flash-tts',voice='Kore';
const names=['GEMINI_API_KEY','GeminiAPI OOTD','GeminiAPI_OOTD','GEMINIAPI_OOTD','GEMINI_API_OOTD','GOOGLE_AI_API_KEY','GOOGLE_API_KEY'];
const uuid=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v);
const reply=(status:number,data:unknown)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
export function narrationText(title:string,body:string){return title.trim()+'.\n\n'+body.replace(/^##\s+/gm,'').trim();}
export async function journalAudio(req:Request,db:SupabaseClient,action:string):Promise<Response>{
 const refresh=action.startsWith('journal-refresh-');
 const operation=refresh?action.replace('journal-refresh-','journal-'):action;
 const finish=async(id:string,lease:string,values:Record<string,unknown>)=>refresh?await db.rpc('ootd_refresh_media_finish',{target_job:id,claim:lease,...values}):await db.rpc('ootd_journal_audio_finish',{job:id,claim:lease,...values});
 if(operation==='journal-claim'){
  const claim=refresh?await db.rpc('ootd_refresh_media_claim',{kind_value:'journal'}):await db.rpc('ootd_journal_audio_claim');if(claim.error)return reply(503,{error:'claim_failed'});
  const job=claim.data;if(!job)return reply(200,{job:null});
  let reason='tts_failed';
  try{
   const key=names.map(n=>{try{return Deno.env.get(n)?.trim()||'';}catch{return '';}}).find(Boolean);
   if(!key){reason='tts_not_configured';throw Error(reason);}
   const text=narrationText(job.title,job.body);if(text.length>10200){reason='text_limit';throw Error(reason);}
   const r=await fetch('https://generativelanguage.googleapis.com/v1beta/models/'+model+':generateContent',{method:'POST',headers:{'x-goog-api-key':key,'Content-Type':'application/json'},body:JSON.stringify({contents:[{parts:[{text}]}],generationConfig:{responseModalities:['AUDIO'],speechConfig:{voiceConfig:{prebuiltVoiceConfig:{voiceName:voice}}}}}),redirect:'error',signal:AbortSignal.timeout(125000)});
   if(!r.ok){reason='tts_http_'+r.status;await r.body?.cancel();throw Error(reason);}
   const data=await r.json(),candidate=data.candidates?.[0];if(candidate?.finishReason!=='STOP'){reason='tts_incomplete';throw Error(reason);}
   const audio=candidate.content?.parts?.find((p:{inlineData?:{data?:string}})=>p.inlineData?.data)?.inlineData;
   if(!audio||typeof audio.data!=='string'||audio.data.length<100||audio.data.length>60_000_000||typeof audio.mimeType!=='string'||!/^audio\/(wav|x-wav|L16|pcm)(;|$)/i.test(audio.mimeType)){reason='tts_invalid_audio';throw Error(reason);}
   return reply(200,{job:{id:job.id,lease:job.lease,audio:audio.data,mime:audio.mimeType}});
  }catch{
   await finish(job.id,job.lease,{code:reason});
   return reply(200,{job:null,deferred:true});
  }
 }
 const id=req.headers.get('x-ootd-media-job'),lease=req.headers.get('x-ootd-media-lease');
 if(!uuid(id)||!uuid(lease))return reply(400,{error:'job'});
 if(operation==='journal-fail'){
  const r=await finish(id,lease,{code:'conversion_failed'});
  return reply(r.error||r.data!==true?409:200,{recorded:r.data===true});
 }
 if(operation!=='journal-upload')return reply(400,{error:'action'});
 const size=Number(req.headers.get('content-length')),seconds=Number(req.headers.get('x-ootd-audio-duration'));
 if(req.headers.get('content-type')!=='audio/mpeg'||!Number.isInteger(size)||size<128||size>8000000||!Number.isInteger(seconds)||seconds<1||seconds>900||!req.body)return reply(400,{error:'media_limit'});
 const valid=refresh?await db.rpc('ootd_refresh_media_allowed',{target_job:id,claim:lease,kind_value:'journal'}):await db.from('ootd_journal_audio_jobs').select('id').eq('id',id).eq('lease',lease).eq('state','working').gt('lease_until',new Date().toISOString()).maybeSingle();
 if(valid.error||(refresh?valid.data!==true:!valid.data))return reply(409,{error:'lease'});
 const reader=req.body.getReader(),bytes=new Uint8Array(size);let offset=0;
 try{while(true){const r=await reader.read();if(r.done)break;if(offset+r.value.length>size){await reader.cancel();return reply(400,{error:'length'});}bytes.set(r.value,offset);offset+=r.value.length;}}finally{reader.releaseLock();}
 if(offset!==size||!(String.fromCharCode(...bytes.subarray(0,3))==='ID3'||(bytes[0]===255&&(bytes[1]&224)===224)))return reply(400,{error:'media_signature'});
 const path=id+'/'+lease+'.mp3',saved=await db.storage.from('ootd-journal-audio').upload(path,bytes,{contentType:'audio/mpeg',upsert:false,cacheControl:'3600'});
 if(saved.error)return reply(503,{error:'storage_failed'});
 const done=await finish(id,lease,{seconds,size_bytes:size,tts_model:model,tts_voice:voice});
 // Never delete a possibly committed receipt on an ambiguous RPC response.
 if(done.error||done.data!==true)return reply(409,{error:'receipt_not_confirmed'});
 return reply(200,{recorded:true});
}
