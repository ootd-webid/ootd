// Server-to-server only. No browser CORS, no credentials or destination in response.
export type RelayEnv={secret:string;apiKey:string;from:string;to:string};
const MAX=7_100_000;
const reply=(status:number,sent=false)=>Response.json({sent},{status,headers:{'Cache-Control':'no-store'}});
const email=/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/;
async function authorized(header:string|null,secret:string){
 if(secret.length<32||!header?.startsWith('Bearer ')||header.length>1024)return false;
 const enc=new TextEncoder(),digest=async(s:string)=>new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(s)));
 const a=await digest(header.slice(7)),b=await digest(secret);let diff=0;
 for(let i=0;i<a.length;i++)diff|=a[i]^b[i];return diff===0;
}
async function body(request:Request){
 if(Number(request.headers.get('content-length'))>MAX)throw Error('size');
 const reader=request.body?.getReader();if(!reader)throw Error('body');
 const chunks:Uint8Array[]=[];let size=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>MAX){await reader.cancel();throw Error('size');}chunks.push(value);}}finally{reader.releaseLock();}
 const bytes=new Uint8Array(size);let at=0;for(const c of chunks){bytes.set(c,at);at+=c.length;}
 return JSON.parse(new TextDecoder().decode(bytes));
}
const runtimeFetch:typeof fetch=(input,init)=>globalThis.fetch(input,init);
const validId=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
export async function relayContact(request:Request,env:RelayEnv,send:typeof fetch=runtimeFetch){
 if(request.method!=='POST')return reply(405);
 const candidate=request.headers.get('idempotency-key')??'';
 const id=validId.test(candidate)?candidate:'';
 const diagnostic=(stage:string,status?:number)=>{if(id)console.info(JSON.stringify({component:'ootd-contact-relay',request_id:id,stage,...(status===undefined?{}:{status})}));};
 if(!await authorized(request.headers.get('authorization'),env.secret)){diagnostic('authorization_rejected');return reply(401);}
 if(!env.apiKey||!env.from||!env.to){diagnostic('configuration_missing');return reply(503);}
 if(!id||!request.headers.get('content-type')?.startsWith('application/json')){diagnostic('request_invalid');return reply(400);}
 let phase='payload_validation';
 try{
  diagnostic('authorized');
  const p=await body(request);
  if(!p||typeof p!=='object'||typeof p.name!=='string'||!p.name.trim()||p.name.length>100||typeof p.email!=='string'||p.email.length>254||!email.test(p.email)||typeof p.phone!=='string'||p.phone.length>25||(p.phone&&!/^[+\d\s().-]{5,25}$/.test(p.phone))||typeof p.message!=='string'||p.message.length<5||p.message.length>4000||!Array.isArray(p.attachments)||p.attachments.length>3)return reply(400);
  let total=0;const attachments:{filename:string;content:string}[]=[];
  for(const item of p.attachments){
   if(!item||typeof item.filename!=='string'||!/^lampiran-[1-3]\.(jpg|png|webp|pdf)$/.test(item.filename)||typeof item.content!=='string'||item.content.length>7_000_000||item.content.length%4!==0||!/^[A-Za-z0-9+/]*={0,2}$/.test(item.content))return reply(400);
   total+=Math.floor(item.content.length*3/4)-(item.content.endsWith('==')?2:item.content.endsWith('=')?1:0);
   if(total>5*1024*1024)return reply(400);
   // Inspect only the initial bytes for the expected file signature.
   const head=atob(item.content.slice(0,16));const ext=item.filename.split('.').at(-1);
   const good=ext==='jpg'?head.charCodeAt(0)===255&&head.charCodeAt(1)===216&&head.charCodeAt(2)===255:ext==='png'?head.startsWith('\x89PNG\r\n\x1a\n'):ext==='webp'?head.startsWith('RIFF')&&head.slice(8,12)==='WEBP':head.startsWith('%PDF-');
   if(!good)return reply(400);attachments.push({filename:item.filename,content:item.content});
  }
  phase='resend_fetch';diagnostic('resend_start');
  const upstream=await send('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+env.apiKey,'Content-Type':'application/json','Idempotency-Key':'ootd-contact-'+id},body:JSON.stringify({from:env.from,to:[env.to],reply_to:p.email,subject:'Pesan baru dari formulir OOTD',text:'Nama: '+p.name+'\nEmail: '+p.email+'\nWhatsApp: '+(p.phone||'-')+'\n\n'+p.message,attachments}),signal:AbortSignal.timeout(15000),redirect:'error'});
  diagnostic('resend_http',upstream.status);
  if(!upstream.ok)return reply(503);
  phase='resend_receipt';
  const receipt=await upstream.json();
  if(typeof receipt.id!=='string'||!receipt.id){diagnostic('resend_receipt_invalid');return reply(503);}
  diagnostic('completed');return reply(200,true);
 }catch{diagnostic(phase+'_exception');return reply(503);}
}
