import {videoUploadLimit} from './video-policy';
// Bounded TUS upload for existing authenticated Studio storage policies.
export const videoChunkSize=6*1024*1024;
export type VideoBucket='ootd-media-masters'|'product-videos';
type Options={project:string;key:string;bucket:VideoBucket;path:string;file:Blob;token:()=>Promise<string>;progress?:(sent:number,total:number)=>void;retrying?:(sent:number,total:number)=>void;fetcher?:typeof fetch;delay?:(ms:number)=>Promise<void>;confirmed?:()=>Promise<boolean>};
export class UploadFailure extends Error{constructor(public status:number){super(status===413?'Ukuran video melebihi batas storage.':status===401||status===403?'Sesi atau izin upload tidak valid. Masuk ulang.':status===409?'File sudah ada atau upload bertabrakan. Muat ulang.':status===415?'Format video ditolak storage.':'Upload video gagal (HTTP '+status+').');}}
const retryable=(e:unknown)=>!(e instanceof UploadFailure)||[408,409,425,429,500,502,503,504].includes(e.status);
const offset=(r:Response)=>{const raw=r.headers.get('Upload-Offset');if(raw===null||!/^\d+$/.test(raw))throw Error('Offset upload tidak tersedia.');return Number(raw);};
export async function uploadVideoResumable(o:Options){
 const project=new URL(o.project);
 if(project.protocol!=='https:'||! /^[a-z0-9]+\.supabase\.co$/.test(project.hostname)||project.username||project.password||project.port||project.pathname!=='/'||project.search||project.hash)throw Error('Alamat storage tidak valid.');
 const direct=project.origin.replace('.supabase.co','.storage.supabase.co'),endpoint=direct+'/storage/v1/upload/resumable';
 if(!o.file.size||o.file.size>videoUploadLimit||!['video/mp4','video/webm'].includes(o.file.type)||!/^[a-f0-9-]{36}\/[a-f0-9-]{36}(?:-video-master|\.(?:mp4|webm))$/.test(o.path))throw Error('File atau lokasi video tidak valid.');
 const fetcher=o.fetcher??fetch,wait=o.delay??(ms=>new Promise(resolve=>setTimeout(resolve,ms)));
 const request=async(url:string,method:string,headers:Record<string,string>,body?:ArrayBuffer)=>{
  const token=await o.token();if(!token)throw new UploadFailure(401);
  const r=await fetcher(url,{method,headers:{Authorization:'Bearer '+token,apikey:o.key,'Tus-Resumable':'1.0.0',...headers},body,signal:AbortSignal.timeout(90000),redirect:'error',credentials:'omit',cache:'no-store'});
  if(!r.ok)throw new UploadFailure(r.status);return r;
 };
 const attempt=async<T>(fn:()=>Promise<T>,onRetry:()=>void=()=>{})=>{let error:unknown;for(let i=0;i<3;i++){try{return await fn();}catch(e){error=e;if(!retryable(e)||i===2)throw e;onRetry();await wait(1000*(i+1));}}throw error;};
 const metadata=Object.entries({bucketName:o.bucket,objectName:o.path,contentType:o.file.type,cacheControl:'3600'}).map(([k,v])=>k+' '+btoa(v)).join(',');
 const created=await attempt(()=>request(endpoint,'POST',{'Upload-Length':String(o.file.size),'Upload-Metadata':metadata,'x-upsert':'false'}),()=>o.retrying?.(0,o.file.size));
 const location=created.headers.get('Location');if(!location)throw Error('Server tidak memberikan sesi upload.');
 const target=new URL(location,endpoint);
 if(![direct,project.origin].includes(target.origin)||target.username||target.password||target.hash||!target.pathname.startsWith('/storage/v1/upload/resumable/'))throw Error('Lokasi sesi upload tidak valid.');
 let sent=0;o.progress?.(0,o.file.size);
 while(sent<o.file.size){
  const begin=sent,end=Math.min(begin+videoChunkSize,o.file.size);
  try{
   sent=await attempt(async()=>{
    try{
     const r=await request(target.href,'PATCH',{'Content-Type':'application/offset+octet-stream','Upload-Offset':String(sent)},await o.file.slice(sent,end).arrayBuffer());
     const next=offset(r);if(next<=sent||next>end)throw Error('Offset upload tidak valid.');return next;
    }catch(e){
     if(!retryable(e))throw e;
     try{
      const head=await request(target.href,'HEAD',{}),next=offset(head);
      if(next<sent||next>end)throw Error('Offset upload tidak valid.');
      if(next>sent)return next;
     }catch(headError){
      // Final response may be lost after the object is already committed.
      if(end===o.file.size&&o.confirmed&&await o.confirmed())return end;
      if(!retryable(headError)&&!(headError instanceof UploadFailure&&headError.status===404))throw headError;
     }
     throw e;
    }
   },()=>o.retrying?.(sent,o.file.size));
  }catch(e){
   if(end===o.file.size&&retryable(e)&&o.confirmed&&await o.confirmed())sent=end;
   else throw e instanceof UploadFailure?e:Error('Koneksi upload video terputus. Coba lagi dengan tab tetap aktif.');
  }
  o.progress?.(sent,o.file.size);
 }
}
