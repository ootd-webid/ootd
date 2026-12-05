import {videoLimit} from './video-cache';
import {isMp4Download} from './mp4-download';
export const videoUploadLimit=25*1024*1024;
export const compressionBudgetMs=20000;
type Compression=(signal:AbortSignal)=>Promise<Blob>;
export async function prepareUploadVideo(file:Blob,compress:Compression,budgetMs=compressionBudgetMs):Promise<{media:Blob;fallback:boolean;reason?:string}>{
 if(!file.size||file.size>videoUploadLimit||!['video/mp4','video/webm'].includes(file.type))throw Error('Pilih video MP4 atau WebM maksimal 25 MB.');
 // MIME and container signature must agree before an uncompressed fallback.
 const valid=file.type==='video/mp4'?await isMp4Download(file):await file.slice(0,4).arrayBuffer().then(b=>b.byteLength===4&&new DataView(b).getUint32(0)===0x1a45dfa3);
 if(!valid)throw Error('Isi file video tidak sesuai format MP4/WebM.');
 if(file.size<=videoLimit)return {media:file,fallback:false};
 const controller=new AbortController();let timer:ReturnType<typeof setTimeout>|undefined;
 const timeout=new Promise<never>((_,reject)=>{
  timer=setTimeout(()=>{controller.abort();reject(Error('Kompresi melewati batas waktu'));},budgetMs);
 });
 try{
  const media=await Promise.race([compress(controller.signal),timeout]);
  if(!media.size||media.size>videoLimit||!['video/mp4','video/webm'].includes(media.type))throw Error('Hasil kompresi tidak sesuai');
  return {media,fallback:false};
 }catch(e){
  return {media:file,fallback:true,reason:e instanceof Error?e.message:'Kompresi tidak tersedia'};
 }finally{clearTimeout(timer);controller.abort();}
}
