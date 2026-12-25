import {videoUploadLimit,videoTransferTimeoutMs} from './video-policy';
import {createClient} from '@supabase/supabase-js';
import {uploadVideoResumable,videoChunkSize,UploadFailure,type VideoBucket} from './video-resumable';
export type TransferProgress={sent:number;total:number;status:'uploading'|'retrying'|'verifying';detail?:string;indeterminate?:boolean};
type Options={project:string;key:string;bucket:VideoBucket;path:string;file:Blob;token:()=>Promise<string>;confirmed:()=>Promise<boolean>;sdkUpload?:()=>Promise<void>;relayUpload?:()=>Promise<void>;progress:(p:TransferProgress)=>void};
export class VideoTransferError extends Error{constructor(public status:number,message:string){super(message);}}
export class VideoConfirmationError extends VideoTransferError{constructor(){super(422,'Transfer diterima tetapi objek belum terkonfirmasi. Muat ulang dan periksa sebelum mencoba kembali.');}}
const retryable=(e:unknown)=>!(e instanceof VideoTransferError||e instanceof UploadFailure)||[0,408,409,425,429,500,502,503,504].includes(e.status);
function statusMessage(status:number){return status===401||status===403?'Izin upload ditolak. Masuk ulang atau periksa akses Studio.':status===413?'Ukuran video melebihi batas storage.':status===415?'Format video ditolak storage.':status===409?'Nama file sudah digunakan.':status?'Storage menolak upload (HTTP '+status+').':'Koneksi upload terputus atau waktu tunggu habis.';}
// Storage's legacy API may return HTTP 400 for duplicate objects or RLS.
export function storageVideoError(http:number,body:unknown){
 const data=body&&typeof body==='object'?body as {statusCode?:unknown;error?:unknown;message?:unknown}:null;
 const raw=[data?.error,data?.message].filter(x=>typeof x==='string').join(' ').toLowerCase();
 const code=Number(data?.statusCode);
 const status=/row.level security|unauthori[sz]ed|forbidden|access denied|invalid jwt/.test(raw)?403:/already exists|duplicate|resourcealreadyexists/.test(raw)?409:/mime type|unsupported media|invalid content.type/.test(raw)?415:Number.isInteger(code)&&code>=400&&code<=599?code:http;
 return new VideoTransferError(status,statusMessage(status));
}
export async function standardVideoUpload(o:Options){
 const project=new URL(o.project);
 if(project.protocol!=='https:'||! /^[a-z0-9]+\.supabase\.co$/.test(project.hostname)||project.username||project.password||project.port||project.pathname!=='/'||project.search||project.hash)throw Error('Alamat storage tidak valid.');
 if(!o.file.size||o.file.size>videoUploadLimit||!['video/mp4','video/webm'].includes(o.file.type)||!/^[a-f0-9-]{36}\/[a-f0-9-]{36}(?:-video-master|\.(?:mp4|webm))$/.test(o.path))throw Error('File atau lokasi video tidak valid.');
 const token=await o.token();if(!token)throw new VideoTransferError(401,statusMessage(401));
 const target=project.origin+'/storage/v1/object/'+o.bucket+'/'+o.path.split('/').map(encodeURIComponent).join('/');
 const bytes=await o.file.arrayBuffer();
 if(bytes.byteLength!==o.file.size)throw new VideoTransferError(422,'Isi file berubah saat dibaca. Pilih ulang video.');
 return new Promise<void>((resolve,reject)=>{
  const xhr=new XMLHttpRequest();
  xhr.upload.onprogress=e=>{if(e.lengthComputable&&e.total>0)o.progress({sent:Math.min(o.file.size,e.loaded),total:o.file.size,status:'uploading'});};
  xhr.upload.onload=()=>o.progress({sent:o.file.size,total:o.file.size,status:'verifying',detail:'Menunggu konfirmasi storage'});
  xhr.onload=()=>{if(xhr.status>=200&&xhr.status<300){resolve();return;}let body:unknown=null;try{body=JSON.parse(xhr.responseText);}catch{}reject(storageVideoError(xhr.status,body));};
  xhr.onerror=xhr.ontimeout=xhr.onabort=()=>reject(new VideoTransferError(0,statusMessage(0)));
  xhr.open('POST',target);xhr.timeout=videoTransferTimeoutMs;
  xhr.setRequestHeader('Authorization','Bearer '+token);xhr.setRequestHeader('apikey',o.key);xhr.setRequestHeader('x-upsert','false');xhr.setRequestHeader('Content-Type',o.file.type);xhr.setRequestHeader('cache-control','max-age=3600');
  xhr.send(bytes);
 });
}
// Use the official SDK's original upload path if XHR encounters a transient
// transport failure. Scope the token and deadline to this one storage client.
export async function sdkVideoUpload(o:Pick<Options,'project'|'key'|'bucket'|'path'|'file'|'token'>){
 const token=await o.token();if(!token)throw new VideoTransferError(401,statusMessage(401));
 const client=createClient(o.project,o.key,{
  accessToken:async()=>token,
  auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},
  global:{fetch:(input,init)=>fetch(input,{...init,signal:init?.signal?AbortSignal.any([init.signal,AbortSignal.timeout(videoTransferTimeoutMs)]):AbortSignal.timeout(videoTransferTimeoutMs)})}
 });
 const {error}=await client.storage.from(o.bucket).upload(o.path,await o.file.arrayBuffer(),{contentType:o.file.type,cacheControl:'3600',upsert:false});
 if(error){const detail=error as Error&{statusCode?:string;status?:number;error?:string};throw storageVideoError(Number(detail.statusCode??detail.status)||0,detail);}
}
// The Studio-only relay avoids browser cross-origin preflights. It forwards
// the user's access token, never a service key, and Storage applies its RLS.
export async function relayVideoUpload(o:Options){
 const token=await o.token();if(!token)throw new VideoTransferError(401,statusMessage(401));
 const target='/api/studio/video-upload/'+o.bucket+'/'+o.path;
 const bytes=await o.file.arrayBuffer();
 return new Promise<void>((resolve,reject)=>{
  const xhr=new XMLHttpRequest();
  xhr.upload.onprogress=e=>{if(e.lengthComputable)o.progress({sent:Math.min(e.loaded,o.file.size),total:o.file.size,status:'uploading',detail:'Jalur upload Studio'});};
  xhr.upload.onload=()=>o.progress({sent:o.file.size,total:o.file.size,status:'verifying',detail:'Menunggu konfirmasi storage melalui Studio'});
  xhr.onload=()=>{if(xhr.status>=200&&xhr.status<300){resolve();return;}let body:unknown=null;try{body=JSON.parse(xhr.responseText);}catch{}reject(storageVideoError(xhr.status,body));};
  xhr.onerror=xhr.ontimeout=xhr.onabort=()=>reject(new VideoTransferError(0,'Transfer melalui Studio gagal. Koneksi terputus atau batas waktu habis.'));
  xhr.open('POST',target);xhr.timeout=videoTransferTimeoutMs;
  xhr.setRequestHeader('Authorization','Bearer '+token);xhr.setRequestHeader('Content-Type',o.file.type);
  xhr.send(bytes);
 });
}
export async function reliableVideoUpload(o:Options,deps:{standard?:typeof standardVideoUpload;resumable?:typeof uploadVideoResumable;delay?:(ms:number)=>Promise<void>}={}){
 const standard=deps.standard??standardVideoUpload,resumable=deps.resumable??uploadVideoResumable,delay=deps.delay??(ms=>new Promise(resolve=>setTimeout(resolve,ms)));
 const finish=()=>o.progress({sent:o.file.size,total:o.file.size,status:'verifying',detail:'Storage mengonfirmasi file'});
 const check=async()=>{
  let timer:ReturnType<typeof setTimeout>|undefined;
  try{return await Promise.race([o.confirmed(),new Promise<boolean>(resolve=>{timer=setTimeout(()=>resolve(false),8000);})]);}
  catch{return false;}finally{clearTimeout(timer);}
 };
 // A successful HTTP response is not enough to link an asset. Wait briefly
 // for storage metadata; never retransmit an acknowledged object blindly.
 const confirmAcknowledged=async()=>{
  for(let i=0;i<3;i++){
   if(i)await delay(400*i);
   if(await check())return;
  }
  throw new VideoConfirmationError();
 };
 const fallback = o.relayUpload
  ? o.sdkUpload ? ['relay','sdk'] as const : ['relay'] as const
  : o.sdkUpload ? ['sdk'] as const : [];
 // Use resumable chunks first for larger files; keep the proven direct route for small videos.
 const methods = o.file.size > videoChunkSize
  ? ['resumable','standard',...fallback] as const
  : ['standard',...(fallback.length ? fallback : ['standard'] as const),'resumable'] as const;
 let last:unknown;
 for(const [i,method] of methods.entries()){
  if(i){o.progress({sent:0,total:o.file.size,status:'retrying',detail:'Percobaan '+(i+1)+' dari '+methods.length});await delay(800*i);}
  let acknowledged=false;
  try{
   o.progress({sent:0,total:o.file.size,status:'uploading'});
   if(method==='standard')await standard(o);
   else if(method==='relay'&&o.relayUpload){await o.relayUpload();}
   else if(method==='sdk'&&o.sdkUpload){o.progress({sent:0,total:o.file.size,status:'uploading',indeterminate:true,detail:'Mengunggah melalui SDK Supabase (jalur alternatif)'});await o.sdkUpload();}
   else await resumable({...o,
    progress:(sent,total)=>o.progress({sent,total,status:'uploading'}),
    retrying:(sent,total)=>o.progress({sent,total,status:'retrying',detail:'Koneksi terputus. Melanjutkan dari bagian yang sudah diterima.'})
   });
   acknowledged=true;
   o.progress({sent:o.file.size,total:o.file.size,status:'verifying',detail:'Memeriksa objek di storage'});
   await confirmAcknowledged();finish();return;
  }catch(e){
   if(acknowledged)throw e;
   last=e;
   const unavailableRoute=(method==='relay'&&e instanceof VideoTransferError||
    method==='resumable'&&e instanceof UploadFailure)&&[404,405,501].includes(e.status);
   if(!retryable(e)&&!unavailableRoute)throw e;
   o.progress({sent:0,total:o.file.size,status:'verifying',detail:'Memeriksa apakah file sudah diterima'});
   if(await check()){finish();return;}
  }
 }
 throw last instanceof Error?last:Error('Upload video gagal setelah beberapa percobaan.');
}
