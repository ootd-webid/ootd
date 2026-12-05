// Only save MP4 bytes as .mp4. MIME or filename alone is not proof.
export async function isMp4Download(blob:Blob){
 if(!blob.size||blob.type.split(';')[0].trim().toLowerCase()!=='video/mp4')return false;
 // MP4 may contain a large leading free/skip box. Follow top-level box
 // boundaries with bounded reads rather than requiring ftyp in the first 4 KiB.
 for(let offset=0,count=0;count<32&&offset+8<=blob.size;count++){
  const bytes=new Uint8Array(await blob.slice(offset,offset+32).arrayBuffer()),view=new DataView(bytes.buffer);
  let size=view.getUint32(0),header=8;
  const type=String.fromCharCode(...bytes.subarray(4,8));
  if(size===1){if(bytes.length<16)return false;size=Number(view.getBigUint64(8));header=16;}
  else if(size===0)size=blob.size-offset;
  if(!Number.isSafeInteger(size)||size<header||size>blob.size-offset)return false;
  if(type==='ftyp'){
   if(size<header+8||bytes.length<header+8)return false;
   const major=String.fromCharCode(...bytes.subarray(header,header+4));
   return major!=='qt  '&&major!=='M4A ';
  }
  offset+=size;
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
