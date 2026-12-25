export type OpsRow={id:string;channel:string;kind:string;slot:string;title:string;stage:string|null;angle:string|null;delivery:string;story:string;comment_status:string;audio:string;priority?:number};
export type OpsReport={as_of:string;day:string;rows:OpsRow[];attention:OpsRow[];totals:{total:number;published:number;attention:number;cancelled:number}};
export type TeamActivity={actor_id:string;events:number;created:number;updated:number;media:number;copies:number;last_activity:string};
export const channelNames:Record<string,string>={facebook:'Facebook',instagram:'Instagram',threads:'Threads',journal:'Journal'};
export const kindNames:Record<string,string>={reels:'Reels',photo:'Foto',multi:'Carousel',text:'Narasi',article:'Artikel'};
export const deliveryNames:Record<string,string>={published:'Terbit terkonfirmasi',uncertain:'Belum pasti',failed:'Gagal',cancelled:'Dibatalkan',processing:'Dalam proses',scheduled:'Terjadwal',overdue:'Lewat jadwal'};
export const detailNames:Record<string,string>={published:'Terbit',ready:'Siap',uncertain:'Belum pasti',failed:'Gagal',missing_asset:'File tidak tersedia',not_recorded:'Belum tercatat',not_applicable:'Tidak berlaku',receipt_only:'Receipt tercatat',queued:'Antrean',generating:'Generate',rendering:'Render',working:'Proses',sending:'Mengirim',submitted:'Diajukan',cancelled:'Dibatalkan',retry:'Coba ulang',verified:'Terverifikasi',provider_verified:'Terverifikasi API',not_found:'Tidak ditemukan'};
export const count=(n:unknown):n is number=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=0;
const date=(v:unknown):v is string=>typeof v==='string'&&Number.isFinite(Date.parse(v));
const row=(x:OpsRow)=>!!x&&typeof x.id==='string'&&Object.hasOwn(channelNames,x.channel)&&typeof x.kind==='string'&&date(x.slot)&&typeof x.title==='string'&&Object.hasOwn(deliveryNames,x.delivery)&&typeof x.story==='string'&&typeof x.audio==='string'&&typeof x.comment_status==='string'&&(x.stage===null||['tofu','mofu','bofu'].includes(x.stage));
export function isOpsReport(v:unknown,day:string):v is OpsReport{
 if(!v||typeof v!=='object')return false;const r=v as OpsReport,t=r.totals;
 return date(r.as_of)&&r.day===day&&Array.isArray(r.rows)&&r.rows.length<=200&&r.rows.every(row)&&Array.isArray(r.attention)&&r.attention.length<=30&&r.attention.every(row)&&!!t&&[t.total,t.published,t.attention,t.cancelled].every(count)&&t.total>=t.published+t.attention+t.cancelled&&t.total>=r.rows.length;
}
export function actionText(r:OpsRow){
 if([r.delivery,r.story,r.comment_status].includes('uncertain'))return 'Periksa receipt di platform. Jangan kirim ulang sebelum status pasti.';
 if(r.delivery==='failed')return 'Tinjau penyebab publikasi gagal di riwayat.';
 if(r.delivery==='overdue')return 'Periksa jadwal dan status worker; jangan kirim ulang secara otomatis.';
 if(r.story==='missing_asset'||r.audio==='missing_asset')return 'Periksa file pada revisi yang sama.';
 if(r.story==='failed')return 'Tinjau kegagalan Story.';
 if(r.audio==='failed')return 'Tinjau pembuatan audio Journal.';
 return 'Tinjau status konten.';
}
export function isTeamActivity(v:unknown):v is {as_of:string;days:number;rows:TeamActivity[]}{
 if(!v||typeof v!=='object')return false;const r=v as {as_of:string;days:number;rows:TeamActivity[]};
 return date(r.as_of)&&r.days===30&&Array.isArray(r.rows)&&r.rows.length<=500&&r.rows.every(x=>!!x&&typeof x.actor_id==='string'&&date(x.last_activity)&&[x.events,x.created,x.updated,x.media,x.copies].every(count)&&x.events>=x.created+x.updated+x.media+x.copies);
}
