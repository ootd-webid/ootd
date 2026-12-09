import {videoUploadLimit} from './video-policy';
// Files from Android pickers may be backed by a temporary content-provider URI.
// Copy the bytes before async auth, compression or network retries; wrapping a
// File in new Blob([file]) alone can keep the same lazy backing store.
export const maxVideoBytes=videoUploadLimit;
export async function snapshotVideoFile(source:Blob,mime:string):Promise<Blob>{
 if(!source.size||source.size>maxVideoBytes||!['video/mp4','video/webm'].includes(mime))throw Error('Pilih MP4 atau WebM maksimal 25 MB.');
 let timer:ReturnType<typeof setTimeout>|undefined;
 try{
  const timeout=new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(Error('File tidak dapat dibaca dalam 45 detik.')),45000);});
  const bytes=await Promise.race([source.arrayBuffer(),timeout]);
  if(bytes.byteLength!==source.size)throw Error('Ukuran file berubah saat dibaca.');
  return new Blob([bytes],{type:mime});
 }catch{
  throw Error('Isi video tidak dapat dibaca dari perangkat. Simpan video ke penyimpanan lokal HP, lalu pilih kembali file tersebut.');
 }finally{clearTimeout(timer);}
}
