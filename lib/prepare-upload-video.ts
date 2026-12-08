import {videoLimit} from './video-cache';
import {videoUploadLimit} from './video-policy';
export {videoUploadLimit} from './video-policy';
export const compressionBudgetMs=240000;
export function uploadVideoMime(name:string,mime:string){
 const declared=mime.trim().toLowerCase().split(';')[0].trim();
 if(declared==='video/mp4'||declared==='video/webm')return declared;
 if(['application/mp4','video/x-m4v'].includes(declared)&&/\.(mp4|m4v)$/i.test(name))return 'video/mp4';
 if(!declared||declared==='application/octet-stream')return /\.mp4$/i.test(name)?'video/mp4':/\.webm$/i.test(name)?'video/webm':'';
 return '';
}
type Compression=(signal:AbortSignal)=>Promise<Blob>;
export async function prepareUploadVideo(file:Blob,compress:Compression,budgetMs=compressionBudgetMs):Promise<{media:Blob;fallback:boolean;reason?:string}>{
 if(!file.size||file.size>videoUploadLimit||!['video/mp4','video/webm'].includes(file.type))throw Error('Pilih video MP4 atau WebM maksimal 25 MB.');
 // Restore the original upload contract: nonempty supported MIME, bounded size.
 // The strict MP4 *download* validator is not an upload parser; valid MP4 may
 // contain leading boxes or metadata beyond its 4 KiB inspection window.
 // Never publish an oversized original when the web encoder fails.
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
  const detail=e instanceof Error?e.message:'';
  throw Error('Video etalase maksimal 5 MB. '+(detail||'Kompresi belum berhasil.')+' File asli tidak dipublikasikan. Coba lagi atau pilih video yang sudah diperkecil.',{cause:e});
 }finally{clearTimeout(timer);controller.abort();}
}
