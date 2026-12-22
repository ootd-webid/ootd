// Published lookbook previews are disposable only after exact final and archive verification.
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const digest=/^[0-9a-f]{64}$/;
export function publishedPreviewCleanup(job:{id:string;product_id:string;source_id:string;state:string;metrics:Record<string,unknown>|null},row:{archive_key?:unknown;product_id?:unknown;quality?:unknown;source_bucket?:unknown;source_path?:unknown;verified_at?:unknown;sha256?:unknown;bytes?:unknown}|null){
 const m=job.metrics;
 if(job.state!=='published'||!m||m.pipeline!=='review-v2'||![job.id,job.product_id,job.source_id].every(v=>uuid.test(v))||job.id===job.source_id||m.master_type!=='image/png')return null;
 const base=job.product_id+'/'+job.id,pre='_preview/cloudflare-lookbook/'+base+'/';
 const paths=[pre+'reference.png',pre+'master.png',pre+'1080.webp',pre+'360.webp'];
 if(m.reference_path!==paths[0]||m.master_path!==paths[1]||m.detail_path!==paths[2]||m.thumbnail_path!==paths[3])return null;
 if(![m.source_sha256,m.master_sha256,m.detail_sha256,m.thumbnail_sha256].every(h=>typeof h==='string'&&digest.test(h)))return null;
 const key='asset:'+job.product_id+':photo:'+job.id;
 if(!row||row.archive_key!==key||row.product_id!==job.product_id||row.quality!=='original'||row.source_bucket!=='ootd-media-masters'||row.source_path!==base+'-photo-master'||!row.verified_at||row.sha256!==m.master_sha256||Number(row.bytes)!==Number(m.master_bytes)||!Number.isSafeInteger(Number(row.bytes))||Number(row.bytes)<=0)return null;
 return {key,paths,source:job.product_id+'/'+job.source_id+'-1080.webp',detail:base+'-1080.webp',thumbnail:base+'-360.webp',sourceHash:String(m.source_sha256),detailHash:String(m.detail_sha256),thumbnailHash:String(m.thumbnail_sha256),masterHash:String(m.master_sha256),masterBytes:Number(row.bytes)};
}
