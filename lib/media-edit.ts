// Never accept arbitrary storage paths from editable text or a stale item.
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function photoPaths(product:string,photo:{id:string;url:string}):string[]{
 if(!uuid.test(product)||!uuid.test(photo.id)||photo.url!==product+'/'+photo.id+'-1080.webp')throw Error('Jalur foto tidak valid.');
 return [product+'/'+photo.id+'-360.webp',photo.url];
}
export function validOwnedVideo(product:string,path:string){
 if(!uuid.test(product))return false;
 const [owner,file,...extra]=path.split('/');
 return owner===product&&extra.length===0&&/\.(mp4|webm)$/.test(file??'')&&uuid.test(file.replace(/\.(mp4|webm)$/,''));
}
export function editedPhotoAlt(previous:string,raw:string){
 const value=raw.trim();
 if(!value||value.length>200||/[\u0000-\u001f\u007f]/.test(value)||/^Visual AI:/i.test(value))throw Error('Teks foto harus berisi 1–200 karakter tanpa penanda AI.');
 return previous.startsWith('Visual AI:')?'Visual AI: '+value:value;
}
export function changeVideoPaths(paths:string[],oldPath:string,replacement?:string){
 const i=paths.indexOf(oldPath);if(i<0)throw Error('Video sudah berubah. Muat ulang.');
 return replacement?paths.map((p,index)=>index===i?replacement:p):paths.filter(p=>p!==oldPath);
}
