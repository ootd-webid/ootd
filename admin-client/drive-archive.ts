import {videoUploadLimit} from '../lib/video-policy';
import {requireAdmin} from './auth';
// The private Drive archive is read through the server, never via public sharing.
export async function downloadArchivedOriginal(sb:Awaited<ReturnType<typeof requireAdmin>>,product_id:string,asset_id:string,kind:'photo'|'video'):Promise<Blob|null>{
 const {data,error}=await sb.auth.getSession();if(error||!data.session)throw Error('Sesi administrator diperlukan.');
 const r=await fetch(process.env.NEXT_PUBLIC_SUPABASE_URL+'/functions/v1/ootd-drive-archive',{method:'POST',headers:{Authorization:'Bearer '+data.session.access_token,apikey:process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY||'','Content-Type':'application/json'},body:JSON.stringify({product_id,asset_id,kind}),cache:'no-store'});
 if(r.status===404)return null;
 if(!r.ok)throw Error('Arsip Google Drive belum dapat diakses. Coba lagi.');
 const blob=await r.blob();if(!blob.size||blob.size>videoUploadLimit||!blob.type.startsWith(kind==='photo'?'image/':'video/'))throw Error('File arsip tidak valid.');
 return blob;
}

import {preferDriveMaster} from '../lib/drive-master-download';
import {masterBucket} from '../lib/media-master';
export function downloadProductMaster(sb:Awaited<ReturnType<typeof requireAdmin>>,product:string,asset:string,kind:'photo'|'video',path:string){return preferDriveMaster(kind,()=>downloadArchivedOriginal(sb,product,asset,kind),async()=>{const r=await sb.storage.from(masterBucket).download(path);return r.error?null:r.data;});}
