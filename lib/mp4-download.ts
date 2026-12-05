// Only save MP4 bytes as .mp4. MIME or filename alone is not proof.
export async function isMp4Download(blob:Blob){
 if(!blob.size||blob.type.split(';')[0].trim().toLowerCase()!=='video/mp4')return false;
 const bytes=new Uint8Array(await blob.slice(0,4096).arrayBuffer()),view=new DataView(bytes.buffer);
 for(let i=0;i+16<=bytes.length;){
  const size=view.getUint32(i),type=String.fromCharCode(...bytes.subarray(i+4,i+8));
  if(type==='ftyp'){
   if(size<16||i+size>bytes.length)return false;
   const major=String.fromCharCode(...bytes.subarray(i+8,i+12));
   return major!=='qt  '&&major!=='M4A ';
  }
  if(size<8||i+size>bytes.length)return false;
  i+=size;
 }
 return false;
}
export async function mp4Download(source:Blob,convert:(source:Blob)=>Promise<Blob>,fallback?:()=>Promise<Blob|null>){
 if(await isMp4Download(source))return {blob:source,converted:false,fallback:false};
 let failure:unknown;
 try{
  if(source.type.split(';')[0].trim().toLowerCase()!=='video/webm')throw Error('Format sumber video tidak valid.');
  const result=await convert(source);
  if(!await isMp4Download(result))throw Error('Hasil konversi bukan MP4 yang valid.');
  return {blob:result,converted:true,fallback:false};
 }catch(e){failure=e;}
 if(fallback){const result=await fallback();if(result&&await isMp4Download(result))return {blob:result,converted:false,fallback:true};}
 throw failure;
}
