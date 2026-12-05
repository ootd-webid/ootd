import {mediaExtension} from './media-master';
export type MasterDownload={blob:Blob|null;source:'drive'|'staging'|'missing'};
function valid(blob:Blob|null,kind:'photo'|'video'){return !!blob&&blob.size>0&&blob.size<=25*1024*1024&&!!mediaExtension(blob.type)&&blob.type.startsWith(kind==='photo'?'image/':'video/');}
// Prefer verified Drive masters. A temporary local original is a safe fallback,
// but never silently downgrade to a derivative when Drive returned an error.
export async function preferDriveMaster(kind:'photo'|'video',drive:()=>Promise<Blob|null>,staging:()=>Promise<Blob|null>):Promise<MasterDownload>{
 let driveError:unknown=null;
 try{const blob=await drive();if(blob!==null){if(!valid(blob,kind))throw Error('File arsip tidak valid.');return {blob,source:'drive'};}}catch(e){driveError=e;}
 const local=await staging();if(valid(local,kind))return {blob:local,source:'staging'};
 if(driveError)throw driveError;
 return {blob:null,source:'missing'};
}
export function masterDownloadSummary(drive:number,staging:number,legacy:number){
 return [drive?drive+' media arsip dari Google Drive.':'',staging?staging+' master asli dari penyimpanan sementara.':'',legacy?legacy+' media memakai versi terbaik yang tersedia karena master tidak tersedia.':''].filter(Boolean).join(' ');
}
