import {contactMaxBytes,contactMaxFiles} from '../lib/contact-limits';

type Limiter={limit(input:{key:string}):Promise<{success:boolean}>};
export type ContactEnv={CONTACT_RESEND_KEY?:string;CONTACT_FROM?:string;CONTACT_TO?:string;CONTACT_LIMITER?:Limiter;CONTACT_GLOBAL_LIMITER?:Limiter};
const response=(status:number,message:string)=>Response.json({sent:status===200,message},{status,headers:{'Cache-Control':'no-store'}});
const emailPattern=/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/;
const signature=(mime:string,a:Uint8Array)=>{
 const ascii=(start:number,count:number)=>String.fromCharCode(...a.slice(start,start+count));
 return mime==='image/jpeg'?a[0]===255&&a[1]===216&&a[2]===255:
 mime==='image/png'?a[0]===137&&ascii(1,3)==='PNG'&&a[4]===13&&a[5]===10&&a[6]===26&&a[7]===10:
 mime==='image/webp'?ascii(0,4)==='RIFF'&&ascii(8,4)==='WEBP':
 mime==='application/pdf'?ascii(0,5)==='%PDF-':false;
};
async function boundedBody(request:Request,max:number){
 if(Number(request.headers.get('content-length'))>max)throw Error('size');
 const reader=request.body?.getReader();if(!reader)throw Error('body');
 const chunks:Uint8Array[]=[];let total=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>max){await reader.cancel();throw Error('size');}chunks.push(value);}}finally{reader.releaseLock();}
 const bytes=new Uint8Array(total);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
 return new Response(bytes,{headers:{'Content-Type':request.headers.get('content-type')??''}}).formData();
}
function base64(bytes:Uint8Array){let s='';for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(s);}
export async function contact(request:Request,env:ContactEnv,send:typeof fetch=fetch){
 if(request.method!=='POST')return response(405,'Metode tidak diizinkan.');
 if(request.headers.get('origin')!==new URL(request.url).origin||!request.headers.get('content-type')?.startsWith('multipart/form-data;'))return response(403,'Permintaan tidak diizinkan.');
 if(!env.CONTACT_RESEND_KEY||!env.CONTACT_FROM||!env.CONTACT_TO||!env.CONTACT_LIMITER||!env.CONTACT_GLOBAL_LIMITER)return response(503,'Pengiriman pesan belum tersedia. Silakan coba lagi nanti.');
 const ip=request.headers.get('CF-Connecting-IP')??'unknown';
 try{
  if(!(await env.CONTACT_LIMITER.limit({key:ip})).success||!(await env.CONTACT_GLOBAL_LIMITER.limit({key:'contact'})).success)return response(429,'Terlalu banyak permintaan. Coba lagi nanti.');
  let form:FormData;try{form=await boundedBody(request,contactMaxBytes+65536);}catch{return response(400,'Ukuran atau format pesan tidak valid.');}
  const field=(key:string)=>{const v=form.get(key);return typeof v==='string'?v.trim():'';};
  const name=field('name'),email=field('email'),phone=field('whatsapp'),message=field('message');
  if(field('website')||!name||name.length>100||email.length>254||!emailPattern.test(email)||phone.length>25||phone&&!/^[+\d\s().-]{5,25}$/.test(phone)||message.length<5||message.length>4000)return response(400,'Periksa kembali nama, email, nomor WhatsApp dan pesan.');
  const attachments=form.getAll('attachment');
  if(attachments.length>contactMaxFiles||attachments.some(f=>typeof f==='string')||attachments.reduce((n,f)=>n+(typeof f==='string'?0:f.size),0)>contactMaxBytes)return response(400,'Lampiran maksimal 3 file dengan total 5 MB.');
  const encoded:{filename:string;content:string}[]=[];
  for(const entry of attachments){if(typeof entry==='string')return response(400,'Lampiran tidak valid.');const bytes=new Uint8Array(await entry.arrayBuffer());if(!signature(entry.type,bytes))return response(400,'Format lampiran tidak didukung.');const extension=({'image/jpeg':'jpg','image/png':'png','image/webp':'webp','application/pdf':'pdf'} as Record<string,string>)[entry.type];encoded.push({filename:'lampiran-'+(encoded.length+1)+'.'+extension,content:base64(bytes)});}
  const result=await send('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+env.CONTACT_RESEND_KEY,'Content-Type':'application/json'},body:JSON.stringify({from:env.CONTACT_FROM,to:[env.CONTACT_TO],reply_to:email,subject:'Pesan baru dari formulir OOTD',text:'Nama: '+name+'\nEmail: '+email+'\nWhatsApp: '+(phone||'-')+'\n\n'+message,attachments:encoded}),signal:AbortSignal.timeout(15000)});
  if(!result.ok)return response(503,'Pesan belum terkirim. Silakan coba lagi nanti.');
  const receipt=await result.json() as {id?:string};if(!receipt.id)return response(503,'Pesan belum terkirim. Silakan coba lagi nanti.');
  return response(200,'Pesan berhasil dikirim.');
 }catch{return response(503,'Pesan belum terkirim. Silakan coba lagi nanti.');}
}
