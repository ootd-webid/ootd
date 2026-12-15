import {maxProductPhotos} from '../lib/media-library';
export const maxBytes=5*1024*1024;
export const maxPixels=32_000_000;
export function photoKind(b:Uint8Array){
 if(b.length<12)return null;
 if(b[0]===255&&b[1]===216&&b[2]===255)return 'jpeg';
 if([137,80,78,71,13,10,26,10].every((n,i)=>b[i]===n))return 'png';
 if(String.fromCharCode(...b.slice(0,4))==='RIFF'&&String.fromCharCode(...b.slice(8,12))==='WEBP')return 'webp';
 return null;
}
// Copy picker bytes before asynchronous storage/auth operations. Some mobile
// content providers expose transient File handles or omit the MIME type.
export async function snapshotPhoto(source:Blob):Promise<Blob>{
 if(!source.size||source.size>maxBytes)throw Error('Ukuran foto maksimal 5 MB.');
 let timer:ReturnType<typeof setTimeout>|undefined;
 let bytes:ArrayBuffer;
 try{
  bytes=await Promise.race([source.arrayBuffer(),new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(Error('timeout')),30000);})]);
  if(bytes.byteLength!==source.size)throw Error('size changed');
 }catch{throw Error('File foto tidak dapat dibaca. Simpan foto ke perangkat, lalu pilih kembali.');}
 finally{clearTimeout(timer);}
 const kind=photoKind(new Uint8Array(bytes));
 if(!kind)throw Error('Gunakan foto JPG, PNG, atau WebP yang valid.');
 const mime='image/'+kind;
 if(source.type&&source.type!=='application/octet-stream'&&source.type!==mime&&!(kind==='jpeg'&&source.type==='image/jpg'))throw Error('Format foto tidak sesuai dengan isi file.');
 return new Blob([bytes],{type:mime});
}
export function photoSize(w:number,h:number,width:number){
 if(!Number.isSafeInteger(w)||!Number.isSafeInteger(h)||w<1||h<1||w*h>maxPixels)throw Error('Resolusi foto melebihi batas.');
 const scale=Math.min(1,width/w,Math.round(width*1.5)/h);
 return {width:Math.max(1,Math.round(w*scale)),height:Math.max(1,Math.round(h*scale))};
}
export function gallerySlot(positions:number[]){return Array.from({length:maxProductPhotos},(_,i)=>i).find(i=>!positions.includes(i));}
async function encodeVariants(file:Blob,widths:number[],ratio:number,limit:number){
 if(!file.size||file.size>maxBytes)throw Error('Ukuran foto maksimal 5 MB.');
 const bytes=new Uint8Array(await file.arrayBuffer());
 const kind=photoKind(bytes);
 if(!kind||file.type!=='image/'+kind)throw Error('Gunakan foto JPG, PNG, atau WebP yang valid.');
 // Reject animation chunks before decoding.
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 if(kind==='png')for(let i=8;i+12<=bytes.length;){const n=view.getUint32(i);if(n>bytes.length-i-12)throw Error('PNG tidak valid.');if(String.fromCharCode(...bytes.slice(i+4,i+8))==='acTL')throw Error('Foto animasi tidak didukung.');i+=12+n;}
 if(kind==='webp')for(let i=12;i+8<=bytes.length;){const n=view.getUint32(i+4,true);if(n>bytes.length-i-8)throw Error('WebP tidak valid.');const chunk=String.fromCharCode(...bytes.slice(i,i+4));if(chunk==='ANIM'||chunk==='ANMF')throw Error('Foto animasi tidak didukung.');i+=8+n+(n%2);}
 const bitmap=await createImageBitmap(new Blob([bytes],{type:file.type}),{imageOrientation:'from-image'}).catch(()=>{throw Error('Foto tidak dapat dibuka atau rusak.');});
 try{
  if(bitmap.width*bitmap.height>limit)throw Error('Resolusi foto melebihi batas.');
  return await Promise.all(widths.map(async width=>{
   const scale=Math.min(1,width/bitmap.width,Math.round(width*ratio)/bitmap.height);
   const size={width:Math.max(1,Math.round(bitmap.width*scale)),height:Math.max(1,Math.round(bitmap.height*scale))},canvas=document.createElement('canvas');canvas.width=size.width;canvas.height=size.height;
   const ctx=canvas.getContext('2d');if(!ctx)throw Error('Browser tidak mendukung pemrosesan foto.');
   ctx.drawImage(bitmap,0,0,size.width,size.height);
   let blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/webp',0.86));
   const target=width<=360?45*1024:220*1024;
   for(const q of [0.80,0.74,0.68,0.60,0.52,0.44,0.36,0.28]){if(!blob||blob.size<=target)break;blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/webp',q));}
   if(!blob||blob.type!=='image/webp'||blob.size>(width===360?80*1024:width===1080?350*1024:maxBytes))throw Error('Konversi WebP gagal.');
   return blob;
  }));
 }finally{bitmap.close();}
}

export function encodePhoto(file:Blob){return encodeVariants(file,[360,1080],1.5,maxPixels);}
export async function encodeCover(file:File){return (await encodeVariants(file,[1600],1,25_000_000))[0];}
